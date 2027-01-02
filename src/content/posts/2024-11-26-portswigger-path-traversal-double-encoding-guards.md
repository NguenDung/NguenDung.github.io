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
readingTime: 5
---

A file-download patch looks bulletproof right up until an HTTP probe swaps `../` for `....//` or `%252e%252e%252f` and pulls `/etc/passwd` straight out of the server anyway. Those bypasses keep working because developers validate the **text representation** of a filename instead of its **canonical location on disk**—and because web stacks frequently disagree on which layer performs URL decoding. Once a single decode pass happens before canonicalization and containment is checked against the resolved filesystem path, entire families of traversal tricks collapse at once.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Why Blocklists & Multi-Pass Decoding Break Down

Path traversal filters usually fail for one of two structural reasons: non-recursive string stripping or a decoding/validation mismatch across layers.

```text
Request: ?file=%252e%252e%252fetc%252fpasswd
   │
   ▼  Layer 1 (Framework query parser decodes once): "%2e%2e%2fetc%2fpasswd"
   │  └─▶ Naive WAF / middleware check: contains "../"? NO -> PASS!
   ▼  Layer 2 (Handler calls unquote() a second time): "../etc/passwd"
   └─▶ Opens /srv/app/public_reports/../etc/passwd -> /etc/passwd (LEAK!)
```

Look closely at the byte math: `%25` is the percent-encoding for `%` (`0x25`), `%2e` is `.` (`0x2E`), and `%2f` is `/` (`0x2F`). On the first decode pass inside the web framework or reverse proxy, `%252e%252e%252f` reduces to `%2e%2e%2f`. Any filter running between pass 1 and pass 2 sees zero dots or slashes and lets the string through. Calling `unquote()` or `decodeURIComponent()` a second time inside the route handler finishes decoding `%2e%2e%2f` into `../` *after* validation already ran.

Non-recursive sanitizers suffer a similar fate: `filename.replace("../", "")` transforms `....//etc/passwd` into `../etc/passwd` in one pass, while `..\` backslashes slip past POSIX-only checks on Windows or mixed-separator adapters. The exact same bug also shows up inside archive extractors (**Zip Slip**): a `.zip` or `.tar` entry named `../../app/config.py` passes an extension check and escapes the extraction root if `tarfile`/`zipfile` writes directly to `os.path.join(extract_dir, member.filename)` without canonicalizing each member path first.

---

## Four Subtle Pitfalls in Path Containment Checks

Even engineers who skip blocklists and check resolved paths regularly run into subtle API traps:

1. **Prefix collision without a boundary separator:** Checking `resolved.startswith("/srv/app/public_reports")` allows a sibling directory named `/srv/app/public_reports_private/secret.txt` to pass! Always append `os.sep` or use `Path.is_relative_to(BASE_DIR)` (Python 3.9+) or `path.relative()` (Node.js).
2. **`pathlib` and `os.path.join` root-override trap:** In Python, `Path("/srv/app/public_reports") / "/etc/passwd"` and `os.path.join("/srv/app/public_reports", "/etc/passwd")` silently discard the left-hand base directory whenever the right-hand argument begins with `/`!
3. **`path.resolve()` vs. `fs.realpathSync()` in Node.js:** `path.resolve()` is purely lexical—it folds `..` segments in memory without touching the disk. If a symlink inside `/srv/app/public_reports` points to `/etc`, `path.resolve()` reports a path inside the base directory while `fs.realpathSync()` follows the symlink and catches the escape. Note also the subtle TOCTOU (time-of-check to time-of-use) gap if untrusted processes can swap symlinks on disk between `realpath()` and `open()`—on Linux, opening the base directory with `O_DIRECTORY` and using `openat2()` with `RESOLVE_BENEATH` eliminates that race at the kernel boundary.
4. **Null bytes and extension checks:** Legacy runtimes or C-backed wrappers can truncate strings at `%00` (`\x00`), bypassing `.endswith(".pdf")` checks before opening the file. Similarly, reverse proxies that normalize `/api/files/..;/admin` (Tomcat/Spring path-parameter semicolons) differently from Nginx can create proxy-to-backend path confusion even without `%2e`.

---

## Canonical Containment in Python, Node.js, and Nginx

The clean pattern decodes **at most once** (remembering that frameworks like Flask `request.args` and Express `req.query` already decode query parameters once!), rejects null bytes and unexpected separators, resolves symlinks on disk, and asserts directory containment:

```python
from pathlib import Path
from urllib.parse import unquote

BASE_DIR = Path("/srv/app/public_reports").resolve()

# Vulnerable pattern: strips once and blindly joins user string
def unsafe_load(raw_param: str) -> bytes:
    cleaned = raw_param.replace("../", "")  # "....//secret.key" -> "../secret.key"
    return (BASE_DIR / cleaned).read_bytes()

# Hardened pattern: single decode, reject separators/nulls, resolve symlinks, assert containment
def safe_load(raw_param: str) -> bytes:
    decoded = unquote(raw_param)
    if "\x00" in decoded or "/" in decoded or "\\" in decoded:
        raise ValueError("Nested paths and null bytes are not permitted")

    candidate = (BASE_DIR / decoded).resolve()
    if not candidate.is_relative_to(BASE_DIR) or not candidate.is_file():
        raise PermissionError("Resolved path escapes base directory")
    return candidate.read_bytes()
```

In Node.js/Express, pass the already-decoded `req.query.file` straight to `fs.realpathSync` without calling `decodeURIComponent()` again, and ensure `rel` is non-empty so someone cannot request the base directory itself:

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

At the reverse proxy layer, watch out for Nginx `alias` directives missing a matching trailing slash. Defining `location /static { alias /var/www/static/; }` lets `/static../secret` traverse one directory upward because Nginx appends the unmatched suffix `../secret` directly onto `/var/www/static/`. Always match trailing slashes and block cross-owner symlinks:

```nginx
location /downloads/ {
    alias /srv/app/public_reports/;
    disable_symlinks if_not_owner from=/srv/app/public_reports;
    add_header X-Content-Type-Options "nosniff" always;
    try_files $uri =404;
}
```

---

## Auditing, Verification Probes & Production Guardrails

Verify your containment guard against normal filenames, single-encoded, double-encoded, and leading-slash probes, and check your Python/Node/Nginx configs for latent traps:

```bash
# 1. Confirm pathlib's leading-slash behavior in Python
$ python3 -c 'from pathlib import Path; print(Path("/srv/app/public_reports") / "/etc/passwd")'
/etc/passwd

# 2. Run live traversal matrix against local server
$ for p in "q4-summary.pdf" "../etc/passwd" "....//etc/passwd" "%2e%2e%2fetc%2fpasswd" "%252e%252e%252fetc%252fpasswd" "/etc/passwd"; do
    code=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:8000/download?file=$p")
    printf "%-32s -> HTTP %s\n" "$p" "$code"
  done
q4-summary.pdf                   -> HTTP 200
../etc/passwd                    -> HTTP 403
....//etc/passwd                 -> HTTP 403
%2e%2e%2fetc%2fpasswd            -> HTTP 403
%252e%252e%252fetc%252fpasswd    -> HTTP 403
/etc/passwd                      -> HTTP 403

# 3. Audit Nginx configs for alias directives missing trailing slashes on location
$ rg -n -A 2 'location\s+[^\{]+[^/]\s*\{' /etc/nginx/
```

For production hardening and detection, replace user-supplied filenames with opaque database UUIDs (`/files/8f3a9c`) whenever possible so raw user strings never touch filesystem APIs at all. When direct filename lookups are unavoidable on Windows hosts, remember that `\\server\share\file` UNC paths and drive-relative paths (`C:secret.txt`) introduce extra bypasses unless slashes, backslashes, and colons are rejected upfront. Mount static asset volumes read-only inside containers running as an unprivileged user (so even a traversal bug cannot read `/etc/shadow` or application secrets), and alert in your WAF/SIEM on bursts of `403`/`404` requests containing `..%2f`, `%252e`, or `\x00`.

---

## File-Serving Security Checklist

- Prefer opaque database IDs mapped to server-controlled paths instead of passing user filenames to filesystem APIs.
- Decode untrusted input **at most once**—never call `unquote()` or `decodeURIComponent()` on parameters already decoded by the web framework.
- Canonicalize on disk with `Path.resolve()` / `fs.realpathSync()` and verify containment with `is_relative_to()` or `path.relative()` (never bare `startswith()`).
- Audit Nginx `alias` blocks for matching trailing slashes and enable `disable_symlinks`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)
