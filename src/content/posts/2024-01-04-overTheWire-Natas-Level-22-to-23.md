---
title: "OverTheWire Natas — Level 22 → 23"
description: "A step by step tutorial for OverTheWire Natas Level 22 → 23."
pubDate: "2024-04-17"
slug: "overTheWire-Natas-Level-22-to-23"
category: "Web"
series: "natas"
seriesOrder: 23
difficulty: "Intermediate"
tags: ["overthewire", "web", "php", "type-juggling", "auth-bypass"]
officialUrl: "https://overthewire.org/wargames/natas/natas23.html"
comments: true
readingTime: 5
---

## Login

URL: [http://natas23.natas.labs.overthewire.org](http://natas23.natas.labs.overthewire.org)

Credentials: **natas23:dIUQcI3uSus1JEOSSWRAEXBG8KbR8tRs**

```bash
# Using curl (optional):
curl -u natas23:dIUQcI3uSus1JEOSSWRAEXBG8KbR8tRs 
  -d 'passwd=123iloveyou' 
  http://natas23.natas.labs.overthewire.org/
```

![homepage](/assets/images/natas/level-22-to-23/homepage.jpg)

---

## Task

Source:

```php
if (array_key_exists("passwd", $_REQUEST)) {
  if (strstr($_REQUEST["passwd"], "iloveyou") && ($_REQUEST["passwd"] > 10)) {
    echo "<br>The credentials for the next level are:<br>";
    echo "<pre>Username: natas24 Password: <censored></pre>";
  } else {
    echo "<br>Wrong!<br>";
  }
}
```

At first glance, the check looks contradictory: how can a password contain the word `"iloveyou"` and simultaneously be greater than `10`? That apparent impossibility is the exact vulnerability. We need **two conditions** to hold at once:

1. `passwd` **contains** `iloveyou` (`strstr()` only checks for a substring anywhere in the string).
2. `passwd > 10` — here’s the catch: in PHP, when you compare a **string to a number**, PHP converts the string to a number before evaluating `>`.

---

## Deep dive: PHP's numeric string coercion

Two subtle PHP behaviors collide inside that single `if` condition:

### 1. `strstr()` is unanchored (and safer against the `0 == false` trap)
`strstr($haystack, $needle)` scans `$haystack` for the first occurrence of `"iloveyou"` and returns the remainder of the string starting at that match (or `false` if absent). Because it isn't anchored to the start or end, arbitrary prefixes can sit right before `"iloveyou"`. Notice that unlike `strpos()`—which returns `0` when a match starts at byte zero and trips up `== false` checks—`strstr()` returns a non-empty string (`"iloveyou..."`), which is always truthy. It *is* case-sensitive, though, so `"ILOVEYOU"` fails.

### 2. Leading-numeric prefix parsing in `>`
In PHP 5/7 (the classic runtime behind these wargames), comparing a `string` against an `int` (`$_REQUEST["passwd"] > 10`) pushes PHP's Zend engine into **numeric comparison mode** (via its internal `is_numeric_string` / `strtod`-style scanner). It reads characters left-to-right:

* If the string **starts with digits** (or a sign/decimal/scientific prefix like `+123`, `10.5`, or `1e2`), PHP parses that leading numeric prefix into an `int` or `float` and **silently stops** at the first non-numeric character (`i` in `iloveyou`).
* If the string **doesn’t** start with digits (like `"iloveyou"` or `"iloveyou999"`), parsing fails on the very first character and evaluates to `0`.
* Watch out for hex strings too: PHP 5 treated `"0x10"` as `16`, whereas PHP 7+ dropped hex-string coercion so `"0x10iloveyou"` evaluates to `0` (`0 > 10` is `false`). Plain decimal digits or `1e2` work everywhere.

```text
  Input string         strstr(..., "iloveyou")   Numeric coercion    > 10 ?
  ──────────────────   ───────────────────────   ────────────────   ────────
  "iloveyou"           truthy ("iloveyou")       0                  false
  "iloveyou999"        truthy ("iloveyou999")    0                  false
  "-99iloveyou"        truthy ("iloveyou")       -99                false
  "10iloveyou"         truthy ("iloveyou")       10                 false
  "10.1iloveyou"       truthy ("iloveyou")       10.1 (float)       TRUE  ✓
  "1e2iloveyou"        truthy ("iloveyou")       100  (float)       TRUE  ✓
  "123iloveyou"        truthy ("iloveyou")       123  (int)         TRUE  ✓
```

So a value like **`123iloveyou`** passes `strstr()` because `"iloveyou"` appears at index 3, converts to the integer `123` in numeric context, and `123 > 10` evaluates to `true`.

One quick sanity check if you're tempted to try PHP array injection here (like `?passwd[]=0`): passing an array into `strstr()` emits a warning and returns `NULL`, which is falsy—so the `&&` short-circuits immediately and rejects the request. You actually need a string with a numeric prefix above `10` (anything from `11iloveyou` up to `1e309iloveyou`, which overflows to `INF > 10`) paired with the `"iloveyou"` substring.

*(Side note for modern PHP: PHP 8.0 overhauled non-numeric string-to-number comparisons so `"foo" == 0` finally became `false`. Instead of coercing `"123iloveyou"` to `123`, PHP 8 converts `10` to `"10"` and compares lexicographically—meaning `"123iloveyou" > "10"` is **still** `true` because `'2' > '0'`, whereas `"2iloveyou" > "10"` would become `true` lexicographically too since `'2' > '1'`! Loose comparisons across mixed types stay weird in every PHP version.)*

---

## Solution

Just post a password that starts with a number strictly greater than `10` and contains `iloveyou`, e.g.:

```
123iloveyou
```

Any numeric prefix above `10` works (`11iloveyou`, `10.1iloveyou`, or scientific notation like `1e2iloveyou`). Notice why `10iloveyou` does **not** work: `10 > 10` is `false` because the check is strictly greater-than, whereas `10.1iloveyou` casts to `float(10.1)` and passes. Because the endpoint reads `$_REQUEST`, you can submit `passwd=123iloveyou` through the HTML form, via query string (`GET`), via `curl -d`, or with Python.

### With Python (optional)

```python
import requests

auth = ("natas23", "dIUQcI3uSus1JEOSSWRAEXBG8KbR8tRs")
data = {"passwd": "123iloveyou"}
r = requests.post("http://natas23.natas.labs.overthewire.org/", auth=auth, data=data)
print(r.text)
```

![result](/assets/images/natas/level-22-to-23/result.jpg)

---

## Password

```
MeuqmfJ8DDKuTr5pcvzFKSwlxedZYEWd
```

---

## Why it works

This is classic **PHP type juggling**:

* `strstr()` doesn’t require equality, only a **substring** anywhere in the input.
* `$_REQUEST["passwd"] > 10` coerces the string to a number, so **prefixing digits** larger than `10` satisfies the numeric comparison while keeping `"iloveyou"` intact for `strstr()`.

---

## Troubleshooting

* **Still “Wrong!”?** → Ensure your value **starts with digits** strictly greater than `10` (`10iloveyou` fails because `10 > 10` is `false`) and **contains** lowercase `iloveyou`.
* **Spaces before digits?** → Leading spaces turn into `0` in numeric context. Avoid them, and double-check you didn't accidentally paste trailing or leading whitespace from a password manager.
* **URL-encoding?** → If you send via GET (`?passwd=...`), remember that unencoded `+` signs in a query string decode as spaces (`+123iloveyou` becomes `" 123iloveyou"` unless encoded as `%2B`); POST (`-d` or `data=...`) is simpler and avoids query-string quirks, especially when automating payloads with special characters.

---

## Defender's view

Whenever validation logic mixes string helpers with loose comparison operators (`<`, `>`, `==`), attackers only need to satisfy the numeric prefix expected by the parser and append whatever substring the text check looks for. This is the exact cousin of PHP's famous `0e` magic-hash bypasses (`md5("240610708") == md5("QNKCDZO")`), where two strings coerce to `0` under `==`.

**Hardening fix:**
* **Validate input types explicitly:** Use `ctype_digit($val)` (for unsigned integers) or `filter_var($val, FILTER_VALIDATE_INT)` before treating a request string as a number—never let `"123iloveyou"` sneak past as `123`.
* **Use strict comparisons:** Stick to `===` / `!==` instead of `==` / `!=` so PHP never silently juggles types across comparisons, and cast validated numbers explicitly with `(int)` before applying range checks like `>` or `<`.
* **Never verify secrets with substring checks:** Compare full tokens or passwords using constant-time `hash_equals()` or verify salted password digests via `password_verify()`.

---

**Nice job 🎉** You just beat a sneaky **substring + type-juggling** combo. On to **natas24**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
