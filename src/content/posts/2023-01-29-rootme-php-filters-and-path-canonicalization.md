---
title: "Root-Me — PHP Wrappers, Local File Inclusion & Path Canonicalization"
description: "Restricting template resolution to strict ID allowlists and realpath prefix checks — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-01-30"
slug: "rootme-php-filters-and-path-canonicalization"
category: "Web"
series: "rootme"
seriesOrder: 4
difficulty: "Intermediate"
tags: ["rootme", "web", "php", "lfi-rfi"]
officialUrl: "https://www.root-me.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ In this intermediate Root-Me Web write-up we're digging into **Root-Me — PHP Wrappers, Local File Inclusion & Path Canonicalization**. Dynamic template loaders look innocent enough—just `include` a page parameter—until stream wrappers turn an unexecuted source file into readable Base64 output.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## How Dynamic Include Statements Expose Source Code

Many PHP routers map a query parameter directly to a filesystem path:

```php
<?php
// Vulnerable dynamic inclusion: user input controls the PHP stream path
$page = $_GET['page'] ?? 'home';
include __DIR__ . '/pages/' . $page . '.php';
```

At first glance, appending `.php` looks like it stops an attacker from reading `/etc/passwd` or `config.inc`. And indeed, including `index.php` normally *executes* the PHP code on the server rather than printing its source. However, PHP's `include` and `require` accept **stream wrappers** (`file://`, `php://`, `zip://`, `phar://`) whenever the parameter controls the start of the path—or even when a prefix like `/pages/` is prepended if `php://filter` is not blocked or if relative traversal reaches the root.

Wait—notice the prefix in the snippet above! If the code prepends `__DIR__ . '/pages/'`, can `php://filter` still work? When the wrapper must appear at the *beginning* of the path (`include $_GET['page'] . '.php'`), `php://filter` triggers directly. When a directory prefix is prepended, traversal sequences (`../../`) allow reading other `.php` files or, combined with log poisoning / uploaded files, arbitrary code execution.

---

## Stream Wrappers Under the Hood

The `php://filter` wrapper lets PHP apply stream filters to a file *before* `include` hands the bytes to the Zend compiler. By applying `convert.base64-encode`, the raw `<?php ... ?>` source text is transformed into pure Base64 ASCII without `<?php` tags—so the PHP engine outputs the encoded bytes directly to the HTTP response instead of executing them!

| Wrapper | Requirement | Security Impact |
|---|---|---|
| `php://filter` | Enabled by default | Reads PHP source (`config.php`, `.env`) as Base64 without executing |
| `php://input` | `allow_url_include = On` | Executes raw POST body as PHP code (RCE) |
| `data://` | `allow_url_include = On` | Inline base64/text payload execution (RCE) |
| `phar://` | PHP < 8.0 metadata unserialize | Triggers deserialization gadget chains on file ops |

---

## Inspecting Base64-Filtered Output Safely

In a controlled lab with `include $_GET['inc'] . '.php';`, requesting `php://filter/convert.base64-encode/resource=conf` returns the Base64-encoded contents of `conf.php` even though `.php` is appended automatically (`resource=conf.php`):

```bash
# Request source code safely via php://filter in a local test environment
curl -s "http://lab.local:8080/index.php?inc=php://filter/convert.base64-encode/resource=conf" \
  | grep -Eo '[A-Za-z0-9+/=]{20,}' \
  | base64 -d
```

Because `convert.base64-encode` removes the `<?php` opening sequence, credentials, database DSNs, and internal routing logic inside `conf.php` are exposed cleanly without triggering syntax errors.

---

## Canonicalization Pitfalls & Strict Allowlist Resolution

Blocklists like `str_replace('../', '', $page)` are notoriously brittle: nested inputs such as `....//` collapse back into `../` after a single pass, and URL-encoding or wrapper schemes bypass naive string filters altogether.

The durable engineering fix is twofold:
1. **Map logical route IDs via an explicit allowlist dictionary** so user input never touches filesystem paths.
2. **If dynamic directory lookup is unavoidable**, canonicalize both the base directory and target path with `realpath()`, enforce a trailing `DIRECTORY_SEPARATOR` prefix check, and confirm `is_file()`.

```php
<?php
declare(strict_types=1);

// Pattern A (Preferred): Static route-to-file allowlist
const PAGE_MAP = [
    'home'    => __DIR__ . '/pages/home.php',
    'about'   => __DIR__ . '/pages/about.php',
    'contact' => __DIR__ . '/pages/contact.php',
];

function resolveStaticPage(string $requested): string
{
    if (!array_key_exists($requested, PAGE_MAP)) {
        http_response_code(404);
        exit('Page not found');
    }
    return PAGE_MAP[$requested];
}

// Pattern B (When loading safe non-executable files from a directory)
function resolveSafeAsset(string $baseDir, string $filename): string
{
    $canonicalBase = realpath($baseDir);
    if ($canonicalBase === false) {
        throw new RuntimeException('Invalid base directory');
    }

    // Restrict filename to basename only; reject slashes and wrappers
    if (basename($filename) !== $filename || str_contains($filename, "\0")) {
        throw new InvalidArgumentException('Invalid filename');
    }

    $candidate = realpath($canonicalBase . DIRECTORY_SEPARATOR . $filename);
    if (
        $candidate === false ||
        !str_starts_with($candidate, $canonicalBase . DIRECTORY_SEPARATOR) ||
        !is_file($candidate)
    ) {
        throw new RuntimeException('Asset not found or outside boundary');
    }
    return $candidate;
}
```

---

## PHP Runtime & Code Hardening Summary

Complement code-level allowlists with strict `php.ini` / PHP-FPM configuration so even secondary bugs cannot escalate to remote inclusion:

```ini
; /etc/php/8.3/fpm/conf.d/99-hardening.ini
allow_url_include = Off
allow_url_fopen = Off
open_basedir = /var/www/html/app:/tmp
expose_php = Off
```

- **Never pass user-controlled strings to `include`, `require`, `include_once`, or `require_once`.**
- **Keep `allow_url_include = Off`** (default in modern PHP) and disable `allow_url_fopen` unless the application explicitly fetches remote HTTP resources via cURL instead.
- **Store secrets outside webroot** and rely on environment variables rather than PHP files sitting adjacent to templates.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/krypton/sui.gif)
