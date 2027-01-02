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
readingTime: 6
---

Blocking paths that start with `/` looks completely reasonable in a quick code review—until you remember how POSIX resolves a relative filename against the PHP process's current working directory (`getcwd()`). **picoCTF 2022 — Forbidden Paths** sits right on that gap: a document reader hosted under `/usr/share/nginx/html/` rejects leading slashes while leaving `../` traversal untouched, letting a relative path walk straight up to `/flag.txt`.

![Suisei Intro](/assets/images/formulaone/suipad.gif)

---

## How VFS Resolution Defeats Leading-Slash Checks

In the challenge setup, the web app serves files from `/usr/share/nginx/html/` while the target file resides at `/flag.txt`. Sending an absolute path triggers a rejection message:

```http
POST /read.php HTTP/1.1
Host: lab.local:8080
Content-Type: application/x-www-form-urlencoded

filename=/etc/passwd

HTTP/1.1 200 OK
Content-Type: text/html; charset=UTF-8

<p>Path not allowed: absolute paths are blocked.</p>
```

Behind the scenes, the vulnerable handler validates only the first byte of the raw string before concatenating it onto the web root:

```php
<?php
// Vulnerable: inspects only leading '/', ignores relative traversal and wrappers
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

Because `str_starts_with($filename, '/')` checks syntax rather than the resolved inode, `../../../../flag.txt` passes unimpeded. Once PHP hands `/usr/share/nginx/html/../../../../flag.txt` to the Linux VFS layer, each `..` dentry steps up one directory toward `/` (and any extra `..` at `/` simply stays at `/`):

```text
  Concatenated path: /usr/share/nginx/html/../../../../flag.txt
                       │    │     │    │    ▲   ▲   ▲   ▲
                       └────┴─────┴────┴────┘   │   │   │
                        4x '..' walks up to '/' ┘   │   │
                                                    ▼
                                              Resolves to /flag.txt
```

Notice why knowing the server's working directory (`getcwd()`) or web root depth barely slows anyone down: because `..` at the filesystem root `/` is a no-op that resolves right back to `/`, sending extra `../` segments (say, eight or twelve instead of four) still lands cleanly on `/flag.txt`. Unlike reading `/etc/passwd` through an exact depth guess, over-shooting with extra `../` levels reliably anchors any relative traversal back to `/` regardless of how deeply nested the document root happens to be. In practice, checking `getcwd()` inside PHP only proves how fragile relative-path assumptions are whenever container base images or Nginx vhost directories shift across deployments.

Notice that naive string-stripping fixes like `str_replace('../', '', $filename)` fail just as badly: a nested string like `....//` collapses back into `../` in a single pass, and mixed separators (`..\`) behave inconsistently across platforms or reverse proxies. Even worse, if an application ever concatenates user input without fixing a directory prefix first, PHP's `file_get_contents()` passes the string through `php_stream_open_wrapper()`—meaning stream wrappers such as `php://filter/convert.base64-encode/resource=/etc/passwd` can execute without touching traditional directory traversal at all.

Because the HTTP `POST` body is parsed directly into `$_POST['filename']` after one URL-decoding pass, double-encoding tricks (`%252e%252e%252f`) will fail against a plain `$_POST` lookup unless the application runs an extra `urldecode()` manually. Calling `urldecode()` on `$_GET` or `$_POST` values is itself a classic footgun: it silently re-introduces `%2e%2e%2f` traversal *after* an upstream WAF or router rule already inspected the single-decoded request.

---

## Subtle PHP Canonicalization Bugs: Sibling Prefixes & Symlinks

Even teams that reach for `realpath()` routinely ship two classic edge-case bugs:

1. **Missing trailing `DIRECTORY_SEPARATOR` in prefix checks:** Suppose your allowed directory is `/var/www/docs` (`$baseReal`) and a sibling directory `/var/www/docs_private/secret.txt` exists on disk. Calling `str_starts_with($fileReal, $baseReal)` *without* appending `DIRECTORY_SEPARATOR` evaluates to `true` because `"/var/www/docs_private/secret.txt"` starts with `"/var/www/docs"`!
2. **Checking before canonicalization (`realpath()`):** Lexical string normalization alone does not follow symlinks. If an untrusted archive or upload workflow drops a symlink inside `/var/www/docs` pointing to `/etc/passwd`, only `realpath()` (which invokes `lstat()`/`readlink()` along every path component) combined with a trailing-separator prefix check catches the escape. When you intentionally want to forbid symlinks even inside the allowed directory, add `!is_link($candidatePath)` before opening the file.
3. **Forgetting `realpath()` returns `false` on missing files:** Unlike lexical path helpers, `realpath()` queries the kernel filesystem and returns `false` whenever any component does not exist or lacks execute (`+x`) traversal permission on parent directories. Always check `$baseReal !== false && $fileReal !== false` before calling `str_starts_with()`, or PHP 8's strict typing will throw a `TypeError` (or implicitly coerce in older versions).

You can observe both behaviors directly from the PHP CLI:

```bash
$ php -r '
$base = "/var/www/docs";
$sibling = "/var/www/docs_private/secret.txt";
var_dump(str_starts_with($sibling, $base));                       // bool(true)  <-- BUG!
var_dump(str_starts_with($sibling, $base . DIRECTORY_SEPARATOR)); // bool(false) <-- SAFE
'
```

---

## Hardening PHP File Reads: Allowlist Maps + `realpath()`

The cleanest fix removes filesystem path arithmetic from user input entirely by mapping opaque public slugs to server-controlled filenames, then keeping `basename()` and canonical `realpath()` containment as defense-in-depth:

```php
<?php
declare(strict_types=1);

const DOCS_DIR = '/usr/share/nginx/html/docs';

// 1. Primary control: map opaque keys to fixed filenames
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

    // 2. Defense-in-depth: strip directory segments, canonicalize, and verify file type
    $safeName = basename(ALLOWED_DOCS[$requestedKey]);
    $baseReal = realpath(DOCS_DIR);
    $fileReal = $baseReal !== false ? realpath($baseReal . DIRECTORY_SEPARATOR . $safeName) : false;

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

Checking `is_file($fileReal)` after `realpath()` ensures directories, FIFOs, and device files (such as `/dev/zero`, which would exhaust memory in `file_get_contents()`) cannot be opened even if someone discovers a valid subpath. For large downloadable assets, pair that check with `readfile()` or `X-Accel-Redirect` (Nginx) / `X-Sendfile` (Apache) so PHP never buffers multi-megabyte files in worker memory.

---

## Local Verification, `open_basedir` & Runtime Monitoring

Test the hardened endpoint locally with PHP's built-in server and `curl` across valid slugs, raw traversal, and URL-encoded `..%2f` payloads:

```bash
$ php -S 127.0.0.1:8088 -t ./public >/dev/null 2>&1 &
$ curl -s -o /dev/null -w "valid=%{http_code}\n" -d "doc=welcome" http://127.0.0.1:8088/read.php
valid=200

$ curl -s -o /dev/null -w "traversal=%{http_code}\n" -d "doc=../../../../etc/passwd" http://127.0.0.1:8088/read.php
traversal=404

$ curl -s -o /dev/null -w "encoded=%{http_code}\n" -d "doc=..%2f..%2fflag.txt" http://127.0.0.1:8088/read.php
encoded=404

# Verify PHP's open_basedir restriction in the active runtime
$ php -i | grep -i '^open_basedir'
```

### Hardening & Detection Checklist
- **Prefer opaque ID/slug lookups:** Never pass user-supplied paths directly into `file_get_contents()`, `readfile()`, `fopen()`, or `include()`, and never call `urldecode()` manually on `$_GET`/`$_POST` values.
- **Enforce `open_basedir` in `php.ini` / PHP-FPM:** Setting `open_basedir = /usr/share/nginx/html/docs:/tmp` prevents PHP file functions from opening files outside the designated tree even if an application bug is introduced later. Note that `open_basedir` is enforced at the PHP stream layer, so pair it with container/OS isolation if the app also invokes external CLI tools via `proc_open()`.
- **Isolate filesystem permissions:** Run PHP-FPM as an unprivileged service account (`www-data`) with read-only mounts where possible, and never store secrets or flags in parent directories readable by the web user.
- **Alert on traversal probes:** Track Nginx/Apache access logs and WAF events for spikes in `../`, `..%2f`, `%2e%2e`, `..%252f`, or `php://` sequences targeting file-serving routes, especially when paired with repeated `403` or `404` status codes from a single client IP.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/behemoth/sui.gif)
