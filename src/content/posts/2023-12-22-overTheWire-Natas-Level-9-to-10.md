---
title: "OverTheWire Natas — Level 9 → 10"
description: "A step by step tutorial for OverTheWire Natas Level 9 → 10."
pubDate: "2024-02-20"
slug: "overTheWire-Natas-Level-9-to-10"
category: "Web"
series: "natas"
seriesOrder: 10
difficulty: "Intermediate"
tags: ["overthewire", "web", "php", "command-injection", "regex-bypass"]
officialUrl: "https://overthewire.org/wargames/natas/natas10.html"
comments: true
readingTime: 4
---

## Login

URL: [http://natas10.natas.labs.overthewire.org](http://natas10.natas.labs.overthewire.org)  
Credentials: **natas10:t7I5VHvpa14sJTUGV0cbEsbYfFP2dmOu**

```bash
# Using curl (optional):
curl -u natas10:t7I5VHvpa14sJTUGV0cbEsbYfFP2dmOu http://natas10.natas.labs.overthewire.org/
```

![homepage](/assets/images/natas/level-9-to-10/homepage.jpg)

## Task

The page provides a **search box** again. But unlike level 9, it restricts some characters, forcing us to look past naive `;` command chaining and abuse how `grep` itself interprets arguments.

## A little bit of Theory

From the source (`index-source.html`):

```php
<?php
$key = "";
if (array_key_exists("needle", $_REQUEST)) {
  $key = $_REQUEST["needle"];
}
if ($key != "") {
  if (preg_match('/[;|&]/',$key)) {
    print "Input contains an illegal character!";
  } else {
    passthru("grep -i $key dictionary.txt");
  }
}
```

At first glance, blocking `;`, `|`, and `&` looks like it kills the classic Level 9 command injection (`; cat /etc/natas_webpass/natas10 #`). Under the hood, though, PHP's `passthru()` still passes the whole interpolated string to `/bin/sh -c` and streams raw stdout straight back into the HTTP response inside `<pre>` tags. Two separate problems remain wide open:

1. **Unquoted shell word-splitting:** Because `$key` isn't wrapped in quotes or `escapeshellarg()`, `/bin/sh` splits our input on whitespace (`$IFS`) into multiple arguments before `execve()` ever launches `/bin/grep`. If your pattern contains shell glob characters like `*` without a dot, the shell itself tries to expand them against filenames in the current working directory before `grep` even sees them; using `.*` avoids matching normal files in the directory while still acting as a wildcard inside `grep`.
2. **Argument injection into `grep`:** `grep` accepts `grep [OPTIONS] PATTERN [FILE...]`. Anything after the first token that isn't a flag becomes an extra `FILE` operand!

### Shell splitting vs. argument injection

When we submit `.* /etc/natas_webpass/natas11`, here is what the shell hands to `grep`:

```
$_REQUEST["needle"] = ".* /etc/natas_webpass/natas11"
         │
         ▼  preg_match('/[;|&]/')  ──▶ passes (no ; | &)
         │
         ▼  /bin/sh -c "grep -i .* /etc/natas_webpass/natas11 dictionary.txt"
         │
         ├─ argv[0] = "grep"
         ├─ argv[1] = "-i"
         ├─ argv[2] = ".*"                          (regex pattern: match any line)
         ├─ argv[3] = "/etc/natas_webpass/natas11"  (extra target file!)
         └─ argv[4] = "dictionary.txt"              (original target file)
```

In POSIX Basic Regular Expressions (which `grep` uses by default without `-E`), `.` matches any single character except newline and `*` repeats it zero or more times. So `.*` matches every line in `/etc/natas_webpass/natas11`—including the password. Bonus quirk: whenever `grep` searches **more than one file**, it automatically prefixes every matching line with `filename:` so you can tell which file a hit came from, making the password line stand out immediately above the dictionary noise.

And notice the regex `/[;|&]/` doesn't block `#` (shell comments), backticks, `$()`, or newlines either—so even without `grep` tricks, the blacklist is leaky on multiple fronts.

**Further reading:**

* <a href="https://www.php.net/manual/en/function.preg-match.php" target="_blank" rel="noopener">PHP: `preg_match`</a>
* <a href="https://owasp.org/www-community/attacks/Command_Injection" target="_blank" rel="noopener">OWASP: Command Injection</a>

## Solution

1. **Inspect the code** and notice blocked symbols (`;`, `|`, `&`)—but no quoting, no `escapeshellarg()`, and no restriction on spaces, regex tokens, or file paths.

   ![source](/assets/images/natas/level-9-to-10/code.jpg)

2. **Exploit `grep` with regex + extra file operand**:

   In the search field, enter:

   ```
   .* /etc/natas_webpass/natas11
   ```

   Or with `curl`:

   ```bash
   curl -u natas10:t7I5VHvpa14sJTUGV0cbEsbYfFP2dmOu \
     --data-urlencode 'needle=.* /etc/natas_webpass/natas11' \
     http://natas10.natas.labs.overthewire.org/
   ```

   *Tip:* If you want to skip the thousands of `dictionary.txt` lines from also being printed, append `#` at the end (`.* /etc/natas_webpass/natas11 #`). Because `#` follows whitespace, `/bin/sh` treats `dictionary.txt` as a comment and drops it completely.

   *Alternative approach:* Since `/[;|&]/` also forgets to filter subshells or newlines, a payload like `$(cat /etc/natas_webpass/natas11)` still triggers command substitution inside `/bin/sh` (searching `dictionary.txt` for the password string wouldn't print it directly, though—whereas `grep` reading `/etc/natas_webpass/natas11` dumps it cleanly, or `grep -h '' /etc/natas_webpass/natas11 #` prints it without the filename prefix).

3. **Read the output**: the password file is echoed directly.

   ![success](/assets/images/natas/level-9-to-10/success.jpg)

## Password

```
UJdqkK1pTu6VLt9UHWAgRZz6sVUZ3lEk
```

## Troubleshooting

* Got “illegal character” message? → Avoid `;`, `|`, `&`. Stick to regex tricks or `#` comments.
* Still seeing empty results? → Make sure you prepend `.*` (it matches everything) and keep a space before `/etc/natas_webpass/natas11`. Without a pattern first, `grep` treats `/etc/natas_webpass/natas11` as the *regex* to look for inside `dictionary.txt`.
* Curl not working? → Add `--data-urlencode` to properly encode spaces and special chars; bare spaces in `-d` break the HTTP request line or get mangled.
* Buried in dictionary output? → Pipe `curl` through `grep natas11` locally, or add ` #` at the end of your payload to silence `dictionary.txt`.

## Hardening note

Character blacklists around shell commands almost never hold up in production: even if you block `;`, `|`, `&`, `$`, backticks, and newlines, **whitespace still enables argument injection** into tools like `grep`, `tar`, `find`, or `git`. Similarly, PHP's `escapeshellcmd()` only escapes metacharacters while leaving spaces intact—meaning an attacker can still inject extra flags or file paths. Wrapping the input in `escapeshellarg()` stops `/bin/sh` word-splitting by enclosing it in single quotes, *but* `grep` would still treat a user-supplied value starting with `-` (like `-f /etc/passwd`) as a CLI flag unless you also place `--` right before the pattern (`grep -i -- $safe_key dictionary.txt`).

Better yet, don't spawn a shell at all: for searching a static word list in PHP, `file('dictionary.txt', FILE_IGNORE_NEW_LINES)` paired with `preg_grep()` or `stripos()` runs completely in-process with zero shell overhead and zero risk of arbitrary file reads.

---

**Nice 🎉** You bypassed the filter by using grep regex and dumped the next password. Onward to **natas11**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
