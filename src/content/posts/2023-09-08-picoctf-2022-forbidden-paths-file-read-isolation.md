---
title: "picoCTF 2022 — Forbidden Paths: Preventing Relative Traversal in PHP"
description: "Using basename() + strict allowlist maps instead of string-prefix checks — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-09-23"
slug: "picoctf-2022-forbidden-paths-file-read-isolation"
category: "Web"
series: "picoctf"
seriesOrder: 60
difficulty: "Beginner"
tags: ["picoctf", "web", "lfi-rfi", "php"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 💙✨ Today we're reviewing **picoCTF 2022 — Forbidden Paths**, a clean Beginner Web challenge that demonstrates why blocking absolute paths in PHP does almost nothing when relative `../` sequences remain valid. Let's look at how the working directory shapes path resolution and how `basename()`, `realpath()`, and explicit lookup maps lock file reads down completely.

![Suisei Intro](/assets/images/formulaone/suipad.gif)

---

## Challenge Overview & Directory Layout

In **Forbidden Paths**, the web application hosts a small document reader under `/usr/share/nginx/html/` (for example, `index.php` and `read.php`) alongside a text file sitting several levels higher at `/flag.txt`. The UI lets visitors supply a `filename` parameter to read static `.txt` files placed in the web root.

When you submit a path starting with `/`, the backend rejects it as an "unauthorized" or "forbidden" path. That gives the *illusion* of confinement to the web directory—until you remember how POSIX filesystems resolve relative paths against the PHP process's current working directory (`getcwd()`).

```http
POST /read.php HTTP/1.1
Host: lab.local:8080
Content-Type: application/x-www-form-urlencoded

filename=/etc/passwd

HTTP/1.1 200 OK
Content-Type: text/html; charset=UTF-8

<p>Path not allowed: absolute paths are blocked.</p>
```

---

## Dissecting the Filter Bypass

The core flaw in this class of PHP file-reader vulnerabilities is checking *what the user string starts with* instead of checking *where the resolved inode actually lives*. Consider a simplified PHP handler representing the broken logic:

```php
<?php
// Vulnerable pattern: rejects leading '/', ignores relative traversal
$filename = $_POST['filename'] ?? '';

if (str_starts_with($filename, '/')) {
    http_response_code(403);
    exit('Path not allowed: absolute paths are blocked.');
}

$target = '/usr/share/nginx/html/' . $filename;
if (file_exists($target)) {
    echo '<pre>' . htmlspecialchars(file_get_contents($target), ENT_QUOTES, 'UTF-8') . '</pre>';
} else {
    http_response_code(404);
    echo 'File not found.';
}
```

Because `str_starts_with($filename, '/')` only inspects the first byte, a relative payload such as `../../../../flag.txt` sails straight past the check. When concatenated onto `/usr/share/nginx/html/`, the kernel's VFS layer walks up four parent directories:

1. `/usr/share/nginx/html/..` → `/usr/share/nginx`
2. `/usr/share/nginx/..` → `/usr/share`
3. `/usr/share/..` → `/usr`
4. `/usr/..` → `/`

From `/`, `flag.txt` resolves directly to `/flag.txt`. Even worse, adding naive string replacements like `str_replace('../', '', $filename)` fails against nested sequences (`....//`) or backslash normalization on cross-platform stacks.

---

## How PHP Resolves Relative Paths vs. Naive Prefix Checks

Another common half-measure is calling `realpath()` and checking `str_starts_with($resolved, $baseDir)` *without* appending a trailing directory separator. Suppose the allowed base directory is `/var/www/docs`:

- If `$baseDir` is checked without a trailing `/`, a sibling directory named `/var/www/docs_private/secret.txt` satisfies `str_starts_with('/var/www/docs_private/secret.txt', '/var/www/docs')`!
- Similarly, if symlinks exist inside `/var/www/docs`, `realpath()` follows the symlink to its target—meaning checking the *un-resolved* string before `realpath()` still exposes arbitrary files, whereas checking the *post-`realpath()`* string with a trailing `DIRECTORY_SEPARATOR` catches both `../` and symlink escapes.

---

## Hardening PHP File Reads with basename(), realpath(), and Allowlists

The strongest defense eliminates user-controlled filesystem paths altogether, or pairs canonicalization with a strict allowlist map:

```php
<?php
declare(strict_types=1);

const DOCS_DIR = '/usr/share/nginx/html/docs';

// 1. Best practice: map opaque public keys to fixed, server-controlled paths
const ALLOWED_DOCS = [
    'welcome' => 'welcome.txt',
    'faq'     => 'faq.txt',
    'terms'   => 'terms.txt',
];

function readSafeDocument(string $requestedKey): string
{
    if (!array_key_exists($requestedKey, ALLOWED_DOCS)) {
        http_response_code(404);
        exit('Document not found.');
    }

    // 2. Defense-in-depth: strip any directory components and canonicalize
    $safeName = basename(ALLOWED_DOCS[$requestedKey]);
    $baseReal = realpath(DOCS_DIR);
    $fileReal = realpath($baseReal . DIRECTORY_SEPARATOR . $safeName);

    if (
        $baseReal === false ||
        $fileReal === false ||
        !str_starts_with($fileReal, $baseReal . DIRECTORY_SEPARATOR) ||
        !is_file($fileReal)
    ) {
        http_response_code(403);
        exit('Access denied.');
    }

    $contents = file_get_contents($fileReal);
    return $contents === false ? '' : $contents;
}
```

Why does combining an allowlist map with `basename()` and `realpath()` work so well?

- **Zero path arithmetic on user input:** The user picks `'faq'`, never `faq.txt` or `../`. Unrecognized keys fail immediately at `array_key_exists`.
- **Canonical boundary check:** `realpath()` resolves all `.`, `..`, and symlinks before `str_starts_with($fileReal, $baseReal . DIRECTORY_SEPARATOR)` verifies strict containment inside `DOCS_DIR/`.
- **Type check with `is_file()`:** Ensures directories, FIFOs, and special device files cannot be opened.

---

## Verification & Container Isolation Takeaways

You can test the hardened handler locally with PHP's built-in development server and `curl` to confirm that traversal attempts, sibling-directory prefixes, and invalid keys all return `403`/`404`:

```bash
$ php -S 127.0.0.1:8088 -t ./public >/dev/null 2>&1 &
$ curl -s -o /dev/null -w "valid=%{http_code}\n" -d "doc=welcome" http://127.0.0.1:8088/read.php
valid=200

$ curl -s -o /dev/null -w "traversal=%{http_code}\n" -d "doc=../../../../etc/passwd" http://127.0.0.1:8088/read.php
traversal=404

$ curl -s -o /dev/null -w "encoded=%{http_code}\n" -d "doc=..%2f..%2fflag.txt" http://127.0.0.1:8088/read.php
encoded=404
```

### Runtime & PHP Hardening Checklist
- **Prefer ID/slug allowlists:** Never pass raw filenames from `$_GET` or `$_POST` to `file_get_contents()`, `readfile()`, or `include()`.
- **Configure `open_basedir`:** In `php.ini` or PHP-FPM pool configs, restrict `open_basedir = /usr/share/nginx/html/docs:/tmp` so even a future regression cannot read `/etc/passwd` or `/flag.txt`.
- **Use least-privilege filesystem permissions:** Run PHP-FPM workers as an unprivileged user (`www-data`) and never place application secrets inside readable parent directories of the web root.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/behemoth/sui.gif)
