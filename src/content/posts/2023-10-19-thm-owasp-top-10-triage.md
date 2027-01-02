---
title: "TryHackMe — OWASP Top 10 Triage Notes"
description: "Key root causes and remediation takeaways from TryHackMe's OWASP Top 10 lab: broken access control, sensitive data exposure, XML external entities, and XSS hygiene."
pubDate: "2023-10-31"
slug: "thm-owasp-top-10-triage"
category: "Web"
series: "tryhackme"
seriesOrder: 3
difficulty: "Beginner"
tags: ["tryhackme", "web", "auth-bypass", "sql-injection", "cookies-sessions", "xss", "xxe"]
officialUrl: "https://tryhackme.com/room/owasptop10"
comments: true
readingTime: 5
---

When triaging a web bug from an HTTP trace or code diff, labeling it with an OWASP category comes *last*. First, you trace where untrusted bytes crossed a trust boundary without verification: an unauthenticated object ID in a query string, a static database backup left inside a public directory, an XML parser resolving external DTDs, or unescaped strings entering an HTML DOM sink. TryHackMe's **OWASP Top 10** room provides clean, isolated sandboxes for studying those exact boundaries and verifying the fixes that close them permanently.

![Suisei Book](/assets/images/picoctf/suisei-6.gif)

## Mapping Trust Boundaries Before Naming Bugs

Every web vulnerability in this lab occurs because one layer hands raw user input to a downstream interpreter or data store without enforcing an invariant:

```text
Client Input (URL / Body / XML / Cookie)
   │
   ├──► [1. AuthZ Middleware] ── missing owner check ──► IDOR / Broken Access Control
   ├──► [2. Static Webroot]   ── exposed .db / .bak  ──► Sensitive Data Exposure
   ├──► [3. SQL / SH / XML]   ── string concat / DTD ──► SQLi / CMDi / XXE
   └──► [4. HTML / JS Sink]   ── unescaped DOM write ──► Stored / Reflected XSS
```

Fixing the bug at the exact boundary—rather than sprinkling regex filters around inputs—is what separates durable remediation from whack-a-mole patching.

---

## Authorization vs. Authentication (IDOR & Session Binding)

In the Broken Access Control exercise, the backend reads a sequential integer (`?note=1`) and pulls that row directly from storage. Authentication ("do you hold a valid session cookie?") passes, while authorization ("does this session own `note=1`?") is never checked, so requesting `?note=0` returns someone else's private record:

```http
GET /note.php?note=0 HTTP/1.1
Host: owasp-lab.thm
Cookie: PHPSESSID=8f3c1e2a94b7d10c55a2e7b9

HTTP/1.1 200 OK
Content-Type: text/html; charset=UTF-8
Set-Cookie: session_note=0; Path=/; HttpOnly; SameSite=Lax
```

Two engineering rules prevent this class of flaw:
1. **Scope queries to the authenticated principal:** Bind every data-access query with `WHERE id = ? AND owner_id = ?` using the server-side `session.user_id`. Switching from sequential integers (`1`, `2`, `3`) to UUIDs helps reduce enumeration only as a secondary layer—if an object UUID leaks via logs or `Referer` headers without an ownership check, access control is still broken.
2. **Protect session tokens in transit and DOM:** Emit `HttpOnly`, `Secure`, and `SameSite=Lax` (or `Strict`) on session cookies so neither XSS nor cross-site form posts can hijack an authenticated session.

---

## Credential Storage and Accidental Webroot Artifacts

The Sensitive Data Exposure lab pairs two common operational mistakes: leaving a SQLite database (`/assets/webapp.db`) inside the web server's document root, and storing user passwords as fast, unsalted digests (`MD5`/`SHA-1`). Static files inside `/assets/` are served directly by Apache or NGINX, bypassing PHP authentication logic altogether:

```bash
# Inspecting an exposed lab SQLite artifact in an authorized sandbox
$ sqlite3 webapp.db "SELECT username, substr(password, 1, 16) || '...' FROM users;"
admin|0d4c1f7e9a32b814...
guest|5f4dcc3b5aa765d6...
```

Unsalted `MD5` and `SHA-1` hashes can be tested at billions of candidates per second on commodity GPUs—and identical passwords across two accounts produce identical digests. Production hardening addresses both sides:
- Keep `.db`, `.sqlite`, `.sql`, `.env`, and `.git` directories completely outside the webroot, and block dotfiles in NGINX/Apache rules as a backstop.
- Enforce TLS 1.2+ with HSTS, and hash passwords with **Argon2id** (memory-hard, resistant to GPU/ASIC cracking) or **bcrypt** (`cost >= 12`) using unique per-user cryptographic salts.

---

## Parser Boundaries: SQL, Shell, and XML External Entities

Injection occurs whenever untrusted text alters an interpreter's abstract syntax tree—turning data into grammar. In the XXE exercise, an endpoint parses XML with external entity expansion enabled, allowing a `<!DOCTYPE>` declaration to instruct the XML parser to read local files from disk:

```xml
<!-- Vulnerable XML payload handled by an unhardened parser -->
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE note [
  <!ENTITY lab_info SYSTEM "file:///etc/hostname">
]>
<contact><name>&lab_info;</name></contact>
```

A subtle trap in legacy PHP and C/Python stacks is assuming an XML parser is safe by default; older versions of `libxml2` with `LIBXML_NOENT` or Python's built-in `xml.etree` / `xml.dom` variants historically left DTD or quadratic entity expansion ("billion laughs") risks open. Never try to regex-block `SYSTEM` or `<!ENTITY` (attackers simply switch UTF-16 encoding or parameter entities); disable DTDs at the parser layer:

```python
# Safe XML parsing in Python using defusedxml (blocks DTDs & external entities)
from defusedxml import ElementTree as SafeET
from defusedxml.common import DTDForbidden

def parse_contact_xml(raw_xml: bytes) -> str:
    try:
        root = SafeET.fromstring(raw_xml)
    except DTDForbidden as exc:
        raise ValueError("XML DTDs and external entities are prohibited") from exc
    return root.findtext("name", default="").strip()
```

Apply the same separation of data and grammar everywhere: parameterized SQL statements (`cursor.execute("SELECT ... WHERE id = %s", (user_id,))`) keep user strings out of the SQL parser, and `subprocess.run(["/usr/bin/id", username], shell=False)` passes arguments straight to `execve()` without invoking `/bin/sh`.

---

## Context-Aware Output Encoding and Defense-in-Depth

Stored and reflected XSS appear when raw input lands inside HTML without encoding `<`, `>`, `"`, `'`, and `&`. One edge case many beginners miss is **context sensitivity**: HTML-entity escaping protects normal element text (`<p>{{name}}</p>`), yet placing that same escaped string inside an unquoted attribute, an inline `<script>` variable, or `<a href="{{url}}">` (`javascript:alert(1)`) still executes JavaScript.

Use `textContent` rather than `innerHTML`, validate URLs against an explicit `https://` / `http://` scheme allowlist, and pair template auto-escaping with a strict `Content-Security-Policy` header:

```http
HTTP/1.1 200 OK
Content-Type: text/html; charset=UTF-8
Content-Security-Policy: default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'
X-Content-Type-Options: nosniff
```

---

## Triage Matrix & Production Detection Signals

| Vulnerability Class | Triage Signal | Durable Fix & Detection |
|---|---|---|
| **Broken Access Control** | Sequential IDs return foreign rows | Enforce `owner_id == session.user_id`; alert on high-rate sequential `403`/`200` ID sweeps |
| **Cryptographic Failures** | Exposed `.db`/`.bak` or fast hashes | Store artifacts outside webroot; use Argon2id; block `.(db\|sql\|bak\|git)` in proxy rules |
| **SQL / Command Injection** | Metacharacters alter query/shell AST | Parameterized queries; `shell=False`; SAST rules (Semgrep) flagging raw f-string SQL |
| **XXE** | `<!ENTITY ... SYSTEM>` leaks local files | Disable DTDs (`defusedxml` / `LIBXML_NONET` without `NOENT`); log rejected DTD payloads |
| **XSS** | Unescaped tags or `javascript:` sinks | Context-aware auto-escaping, `textContent`, strict CSP reporting (`report-to`) |

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/re/sui.gif)
