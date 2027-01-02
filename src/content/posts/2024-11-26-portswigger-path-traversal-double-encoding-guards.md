---
title: "PortSwigger — Path Traversal: Canonicalizing After Single Decoding Pass"
description: "Resolving realpath() once and asserting containment within the base directory — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-02-10"
slug: "portswigger-path-traversal-double-encoding-guards"
category: "Web"
series: "portswigger"
seriesOrder: 30
difficulty: "Beginner"
tags: ["portswigger", "web", "lfi-rfi", "http"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Directory traversal bugs persist because developers keep reaching for string-stripping filters—removing `../` once, checking `startsWith`, or decoding URL parameters twice in different layers. In this note, we look at why blocklist filters collapse against `....//` and double-encoding, and how a single decode followed by filesystem canonicalization solves path traversal cleanly across Python, Node.js, and Nginx.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Why String Stripping and Multi-Pass Decoding Fail

Every fragile path filter makes the same mistake: it validates the **representation** of a filename instead of its **resolved location on disk**.

Consider two classic bypasses:
- **Non-recursive stripping:** `filename.replace("../", "")` turns `....//etc/passwd` into `../etc/passwd` after a single pass.
- **Decoding/validation mismatch:** Middleware inspects `?file=%252e%252e%252fetc%252fpasswd` (no `..` visible yet!), passes it through, and then the route handler calls `unquote()` a second time—decoding `%252e` into `%2e` and then into `.`—after the check already ran.

Null bytes (`%00`) in older runtimes, mixed path separators (`..\`), and symlinks inside the upload root create similar gaps when validation stops at raw string inspection.

---

## Anatomy of Double-Encoding and Non-Recursive Filters

Look at the order of operations in a vulnerable file-download route compared with a canonical containment check:

```python
from pathlib import Path
from urllib.parse import unquote

BASE_DIR = Path("/srv/app/public_reports").resolve()

# Vulnerable pattern: checks before full normalization or strips once
def unsafe_load(raw_param: str) -> bytes:
    cleaned = raw_param.replace("../", "")  # "....//secret.key" -> "../secret.key"
    return (BASE_DIR / cleaned).read_bytes()

# Hardened pattern: single decode, reject null bytes, resolve symlinks, assert containment
def safe_load(raw_param: str) -> bytes:
    decoded = unquote(raw_param)
    if "\x00" in decoded or "/" in decoded or "\\" in decoded:
        raise ValueError("Nested paths and null bytes are not permitted")

    candidate = (BASE_DIR / decoded).resolve()
    if not candidate.is_relative_to(BASE_DIR) or not candidate.is_file():
        raise PermissionError("Resolved path escapes base directory")
    return candidate.read_bytes()
```

Notice two critical properties in `safe_load`:
1. `unquote()` runs **exactly once** (assuming the web framework has not already decoded the query string—never decode twice!).
2. `Path.resolve()` expands `..` segments and follows symlinks **before** `is_relative_to(BASE_DIR)` verifies containment.

---

## Safe Path Resolution in Python, Node.js, and Nginx

In Node.js/Express, `req.params` and `req.query` are already decoded once by the framework, so calling `decodeURIComponent()` again introduces a double-decoding bug. Use `fs.realpathSync` (which resolves symlinks, unlike `path.resolve`) and `path.relative` to verify containment:

```javascript
import fs from "node:fs";
import path from "node:path";

const BASE_REAL = fs.realpathSync("/srv/app/public_reports");

export function resolveSafeReport(filename) {
  if (!filename || filename.includes("\0")) {
    throw new Error("Invalid filename");
  }
  const joined = path.join(BASE_REAL, filename);
  const targetReal = fs.realpathSync(joined);
  const rel = path.relative(BASE_REAL, targetReal);

  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("Path traversal blocked");
  }
  return targetReal;
}
```

At the reverse-proxy layer, misconfigured Nginx `alias` directives create off-by-one traversal (`location /static { alias /var/www/static/; }` allows `/static../secret` because Nginx concatenates the unmatched URI tail directly onto the alias path). Always match trailing slashes, avoid forwarding raw undecoded `request_uri` strings across proxy hops, and disable symlinks unless explicitly owned:

```nginx
location /downloads/ {
    alias /srv/app/public_reports/;
    disable_symlinks if_not_owner from=/srv/app/public_reports;
    add_header X-Content-Type-Options "nosniff" always;
    try_files $uri =404;
}
```

---

## Automated Traversal Probe Verification

Run a quick regression matrix against your local test server after patching to confirm normal files return `200` while traversal variants fail closed:

```bash
$ for p in "q4-summary.pdf" "../etc/passwd" "....//etc/passwd" "%2e%2e%2fetc%2fpasswd" "%252e%252e%252fetc%252fpasswd"; do
    code=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:8000/download?file=$p")
    printf "%-32s -> HTTP %s\n" "$p" "$code"
  done
q4-summary.pdf                   -> HTTP 200
../etc/passwd                    -> HTTP 403
....//etc/passwd                 -> HTTP 403
%2e%2e%2fetc%2fpasswd            -> HTTP 403
%252e%252e%252fetc%252fpasswd    -> HTTP 403
```

---

## File-Serving Security Checklist

- Prefer opaque database IDs (`/files/8f3a9c`) mapped to server-controlled paths instead of passing user-supplied filenames to filesystem APIs.
- Decode untrusted input **at most once** before canonicalization—never stack `unquote()`/`decodeURIComponent()` on top of framework-decoded parameters.
- Canonicalize with `realpath()` (`Path.resolve()`, `fs.realpathSync()`) so symlinks and `..` segments are fully resolved prior to checking directory containment.
- Audit Nginx `alias` blocks for matching trailing slashes and run file-serving workers with minimal filesystem read permissions.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)
