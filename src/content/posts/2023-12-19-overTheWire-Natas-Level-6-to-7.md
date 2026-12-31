---
title: "OverTheWire Natas — Level 6 → 7"
description: "A step by step tutorial for OverTheWire Natas Level 6 → 7."
pubDate: "2024-02-07"
slug: "overTheWire-Natas-Level-6-to-7"
category: "Web"
series: "natas"
seriesOrder: 7
difficulty: "Intermediate"
tags: ["overthewire", "web", "php", "lfi-rfi"]
officialUrl: "https://overthewire.org/wargames/natas/natas7.html"
comments: true
readingTime: 4
---

## Login

URL: [http://natas7.natas.labs.overthewire.org](http://natas7.natas.labs.overthewire.org)

Credentials: **natas7:bmg8SvU1LizuWjx3y7xkNERkHxGre0GS**

![homepage](/assets/images/natas/level-6-to-7/homepage.jpg)

## Task

The site shows two navigation links (“Home”, “About”), and clicking either updates the query string:

```text
index.php?page=home
```

Also, peeking at the page’s HTML source (`Ctrl+U`) drops a helpful comment: `hint: password for webuser natas8 is in /etc/natas_webpass/natas8`. Our goal is to turn that `page` parameter into an arbitrary file read to pull **natas8**’s password.

## How path traversal works in Linux VFS & PHP

When a minimal PHP router renders pages via query parameters, it often looks something like:

```php
include($_GET['page']);
// or: include("pages/" . $_GET['page'] . ".php");
```

Without validation, any path string we put into `page` gets handed straight to the OS kernel’s **Virtual File System (VFS)** path resolver. In POSIX filesystems, every directory contains two special entries: `.` (current directory) and `..` (parent directory). One quirky property of `/` (the filesystem root) is that its `..` entry points right back to `/` itself:

```text
/var/www/natas/natas7/pages/   (starting relative base)
  └── ../..                    -> climbs toward /var/www/natas/
  └── ../../../../../../../..  -> hits /, extra ../ clamp harmlessly at /
  └── /etc/natas_webpass/natas8 -> walks down to target password file!
```

That’s why throwing ten `../` segments in a row works reliably even when you don’t know the exact depth of the web root: once you hit `/`, extra `../` hops are no-ops.

Why use `../` instead of just passing `/etc/natas_webpass/natas8` directly? Suppose the backend prefixes a directory like `include("pages/" . $_GET['page'])`. Passing `/etc/natas_webpass/natas8` produces `pages//etc/natas_webpass/natas8` (which fails), whereas `../../../../../../../../../../etc/natas_webpass/natas8` walks cleanly out of `pages/` back to `/`.

Two extra under-the-hood details matter here:

* **Why `natas7` can read `natas8`’s file:** OverTheWire isolates levels with Linux DAC permissions. The Apache/PHP worker for `natas7` runs with read permission on `/etc/natas_webpass/natas8`, while `/etc/natas_webpass/natas9` is locked down so `natas7` cannot skip levels.
* **Why `include()` is riskier than `readfile()`:** `readfile()` only prints raw bytes, whereas PHP’s `include()` *parses and executes* any `<?php ... ?>` blocks inside the target file. Because `/etc/natas_webpass/natas8` contains plain text and no PHP tags, `include()` simply echoes it to stdout—turning a Local File Inclusion (LFI) bug into clean file disclosure. If you ever try to read a `.php` file the same way, PHP executes it silently instead of printing its source (unless you wrap it with `php://filter/convert.base64-encode/resource=...`). And if an attacker can plant PHP code into a readable log or temp file, that same `include()` escalates straight to remote code execution.

**Further reading:**

* <a href="https://owasp.org/www-community/attacks/Path_Traversal" target="_blank" rel="noopener">OWASP: Path Traversal</a>
* <a href="https://www.php.net/manual/en/function.include.php" target="_blank" rel="noopener">PHP: include</a>

## Solution

1. **Inspect the `page` parameter**

   Click **Home** or **About** and watch the URL bar:

   ```text
   http://natas7.natas.labs.overthewire.org/index.php?page=home
   ```

   Notice there’s no `.php` extension in `home`—a strong signal that the server either appends nothing (meaning `home` itself is a filename) or maps relative paths directly.

2. **Traverse to the password file**

   Replace the value of `page` with a traversal path climbing out of the web root and into `/etc/natas_webpass/natas8`:

   ```text
   http://natas7.natas.labs.overthewire.org/index.php?page=../../../../../../../../../../etc/natas_webpass/natas8
   ```

3. **Read the output**

   The response renders the normal wrapper HTML alongside the contents of `/etc/natas_webpass/natas8`—the password for **natas8**.

![success](/assets/images/natas/level-6-to-7/success.jpg)

## Checking via `curl`

If you want to verify the file read cleanly from the terminal without browser formatting getting in the way:

```bash
curl -s -u natas7:bmg8SvU1LizuWjx3y7xkNERkHxGre0GS \
  "http://natas7.natas.labs.overthewire.org/index.php?page=../../../../../../../../../../etc/natas_webpass/natas8"
```

The password sits right inside the response body between the page’s header and footer markup.

## Password

```text
xcoXLmzMkoIP9D7hlgPlh9XD7OgLAe5Q
```

## Troubleshooting & edge cases

* **Shows the normal page again?** → Ensure you kept `index.php?page=...` and used enough `../` segments to reach `/`.
* **URL-encoding or naive filter issues?** → Some real-world apps strip `../` once (`str_replace("../", "", $page)`) or block raw slashes; try `%2e%2e%2f` if a proxy/WAF decodes differently, or `....//` against non-recursive `../` stripping.
* **403/404 or blank output?** → Double-check the exact target path: `/etc/natas_webpass/natas8`. If you test `/etc/natas_webpass/natas9`, PHP will fail with a permission denied warning because `natas7` doesn’t own that level’s secret.

## Defender's view

Never build filesystem paths directly from `$_GET` or `$_POST` strings—especially inside `include` or `require`. Map user-facing slugs through an explicit allowlist (`$routes = ['home' => __DIR__ . '/pages/home.php', 'about' => __DIR__ . '/pages/about.php']`) and reject unknown keys with `404`. As defense in depth, disable `allow_url_include` in `php.ini`, restrict PHP to its app directory via `open_basedir`, and enforce strict OS file permissions so the web user can only read what it actually needs to serve.

---

**Nice job 🎉** You spotted an include-by-parameter pattern and used path traversal to exfiltrate the next level’s password!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
