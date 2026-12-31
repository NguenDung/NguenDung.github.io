---
title: "OverTheWire Natas — Level 23 → 24"
description: "A step by step tutorial for OverTheWire Natas Level 23 → 24."
pubDate: "2024-04-22"
slug: "overTheWire-Natas-Level-23-to-24"
category: "Web"
series: "natas"
seriesOrder: 24
difficulty: "Intermediate"
tags: ["overthewire", "web", "php", "type-juggling", "auth-bypass"]
officialUrl: "https://overthewire.org/wargames/natas/natas24.html"
comments: true
readingTime: 5
---

## Login

URL: [http://natas24.natas.labs.overthewire.org](http://natas24.natas.labs.overthewire.org)

Credentials: **natas24:MeuqmfJ8DDKuTr5pcvzFKSwlxedZYEWd**

```bash
# Using curl (optional):
curl -u natas24:MeuqmfJ8DDKuTr5pcvzFKSwlxedZYEWd 
  "http://natas24.natas.labs.overthewire.org/?passwd[]=0"
```

![homepage](/assets/images/natas/level-23-to-24/homepage.jpg)

---

## Task

The source:

```php
if (array_key_exists("passwd", $_REQUEST)) {
  if (!strcmp($_REQUEST["passwd"], "<censored>")) {
    echo "You are an admin!";
    // print password
  } else {
    echo "Wrong!";
  }
}
```

At first, it looks like we have to guess an unknown `<censored>` password—and there is no SQL query, debug flag, or second helper endpoint to leak it. Look closer at the function validating the password: it uses `!strcmp(...)`.

---

## A little bit of Theory

Two separate PHP mechanics combine here to turn a runtime type error into a full authentication bypass:

### 1. Bracket notation turns query parameters into arrays
When PHP's `php_treat_data` input parser populates `$_GET`, `$_POST`, and `$_REQUEST`, parameter names ending with `[]` (or `[key]`) are not kept as literal string keys. Sending `?passwd[]=0`, `?passwd[]=`, `?passwd[foo]=bar`, or even nested `?passwd[][]=0` instructs PHP to construct an **array** under `$_REQUEST["passwd"]` (such as `array(0 => "0")`) instead of a `string`.

### 2. `strcmp()` returns `NULL` on arrays, and `!NULL` is `true`
* Normally, `strcmp(string $str1, string $str2)` returns **0 if strings are equal**, a negative integer if `$str1 < $str2`, and a positive integer if `$str1 > $str2`.
* Under the hood in PHP 5 and PHP 7 (`ext/standard/string.c`), `strcmp()` invokes `zend_parse_parameters` expecting two string arguments (`"ss"`). When handed an **array**, parameter parsing fails before any character comparison even runs. Rather than aborting execution, PHP will:
  * emit a non-fatal warning (`strcmp() expects parameter 1 to be string, array given`),
  * and fall back to returning **`NULL`**.
* Because the `if` statement negates the return value with `!strcmp(...)` (and in similar codebases, `strcmp(...) == 0`), PHP coerces `NULL` to `false` (or `0`), so **`!NULL` evaluates to `true`** and `NULL == 0` evaluates to `true`!

```text
  GET /?passwd[]=0
        │
        ▼
  PHP Input Parser     ──> $_REQUEST["passwd"] = ["0"]  (type: array)
        │
        ▼
  strcmp(array, str)   ──> zend_parse_parameters fails -> Warning + returns NULL
        │
        ▼
  !NULL                ──> coerces to !false == TRUE  ──> Admin access!
```

*(Note: PHP 8.0 finally closed this gap by promoting internal function parameter mismatches from a warning + `NULL` return to a fatal `TypeError` exception. Legacy PHP 5/7 targets—and any custom userland helper that returns `null` or `false` on unexpected input—still fall straight into this trap.)*

Compare this with **Natas 23**: on the previous level, sending `?passwd[]=0` failed because `strstr()` returned `NULL` inside a positive truthiness check (`if (strstr(...))`). Here, the developer negated the function call (`!strcmp(...)`) because `strcmp()` uses `0` to mean "equal"—and in PHP, `NULL` and `0` are both falsy, turning an error return into an accidental `"pass"`.

---

## Solution

Just send `passwd[]` as a parameter (an array instead of a string):

```
http://natas24.natas.labs.overthewire.org/?passwd[]=0
```

Without knowing a single character of `<censored>`, the server emits a warning (often visible right above the page when `display_errors` is on, which in real pentests is also a dead giveaway that the backend runs PHP < 8!) and still treats the comparison as valid, giving us the password. Because `strcmp()` bails out during parameter parsing before reading any elements, the contents inside `passwd[]` don't matter at all—even an empty `?passwd[]=` works identically.

---

### Python version

```python
import requests

url = "http://natas24.natas.labs.overthewire.org/"
auth = ("natas24", "MeuqmfJ8DDKuTr5pcvzFKSwlxedZYEWd")

# Send passwd[] as array
r = requests.get(url, auth=auth, params={"passwd[]": "0"})
print(r.text)
```

![result](/assets/images/natas/level-23-to-24/result.jpg)

Notice that `requests` automatically percent-encodes `{"passwd[]": "0"}` into `?passwd%5B%5D=0` on the wire, which Apache and PHP decode back into `passwd[]` right before `php_treat_data` builds the array. If you look closely at the server output in `r.text`, you will see the `You are an admin!` banner followed immediately by the credentials for **natas25**.

### `curl` globbing trap & `POST` alternative

Here is a handy CLI gotcha: `curl` treats `[` and `]` as URL range-globbing syntax by default (`[0-9]`, `[a-z]`), and shells like `zsh` also try to glob unquoted `[]` before `curl` even runs. Always wrap the URL in quotes and pass `-g` (`--globoff`) so `curl` transmits the brackets literally. Since the script reads `$_REQUEST`, sending a `POST` body works identically:

```bash
curl -g -u natas24:MeuqmfJ8DDKuTr5pcvzFKSwlxedZYEWd \
  -d "passwd[]=0" \
  "http://natas24.natas.labs.overthewire.org/"
```

---

## Password

```
ckELKUWZUfpOv6uxS6M7lXBpBssJZ4Ws
```

---

## Troubleshooting

* **Still “Wrong”?** → Make sure you use `passwd[]` (with square brackets), not just `passwd`. Sending `passwd=0` passes a string, so `strcmp()` compares `"0"` against `<censored>`, returns a non-zero integer, and `!strcmp(...)` becomes `false`.
* **Why does it work?** → Because of PHP’s weak typing (`!NULL === true`) and `strcmp`'s legacy behavior of returning `NULL` when handed an array instead of a string.
* **No warning visible?** → Sometimes warnings are suppressed (`display_errors = Off`) or hidden inside HTML markup; the bypass logic still succeeds silently.
* **`curl` complaining about a bad range?** → Pass `-g` (`--globoff`) and quote the URL so neither `curl` nor your shell expands `[]`.

---

## Why this matters in production

Implicitly trusting that an HTTP query or form parameter arrives as a `string` is one of the classic type-confusion bugs across web stacks. In legacy PHP applications, the exact same `param[]` array trick breaks several other core functions:

* `md5($_GET['a']) === md5($_GET['b'])` and `sha1()`: both return `NULL` with a warning on arrays, making two completely unrelated array inputs satisfy `NULL === NULL`!
* `preg_match()` and `strlen()`: return `false` or `NULL` on arrays, silently bypassing regex allowlists or length checks.
* **Modern JSON APIs:** Even outside PHP, JSON request bodies let attackers swap expected strings for arrays or objects (`{"passwd": ["0"]}` or `{"passwd": {"$ne": ""}}`), triggering downstream type confusion and NoSQL injection in Node.js or Python handlers.

**Hardening fix:**
* **Assert input types at the boundary:** Check `is_string($_REQUEST["passwd"])` before passing user input into string functions.
* **Use strict comparisons:** Write `strcmp($a, $b) === 0` rather than `!strcmp(...)` or `== 0`, because `NULL === 0` evaluates to `false`.
* **Prefer `hash_equals()` and PHP 8+:** `hash_equals()` compares secrets in constant time (and rejects non-strings), while PHP 8+ turns mismatched parameter types into hard `TypeError` exceptions.

---

**Boom 🎉** You just bypassed a password check using **array injection + strcmp weakness**. On to **natas25**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
