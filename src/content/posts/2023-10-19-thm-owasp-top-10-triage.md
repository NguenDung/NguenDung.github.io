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
readingTime: 4
---

Halloo, **SuiiKawaii** dessu!! ✨ TryHackMe's **OWASP Top 10** room is a great sandbox for seeing how seemingly small web implementation shortcuts turn into high-impact bugs. Instead of just memorizing vulnerability names, these field notes focus on how to triage each root cause in HTTP traffic and code, and what clean engineering fixes actually eliminate the flaw.

![Suisei Book](/assets/images/advice/book.gif)

## Lab Scope & How to Triage Web Findings

When triaging a web application, every finding boils down to one question: *what did the server trust without verifying?* Whether it is an unauthenticated identifier in a URL, a legacy hash algorithm, an XML parser's default entity resolver, or unescaped user input inside HTML, recognizing the exact failure pattern speeds up both auditing and remediation.

---

## Broken Access Control & Session Hygiene

In the Broken Access Control (IDOR) exercise, the backend fetches notes by a predictable numeric query parameter (`?note=1`) while forgetting to verify that the authenticated session actually owns that record. Changing `?note=1` to `?note=0` returns another user's private note because authentication ("who are you?") was checked without authorization ("may you read this object?").

```http
GET /note.php?note=0 HTTP/1.1
Host: owasp-lab.thm
Cookie: PHPSESSID=8f3c1e2a94b7d10c55a2e7b9

HTTP/1.1 200 OK
Content-Type: text/html; charset=UTF-8
Set-Cookie: session_note=0; Path=/; HttpOnly; SameSite=Lax
```

Notice two defensive rules here:
1. **Bind queries to the authenticated principal:** Every object lookup must scope by `owner_id = current_user.id`, or use unguessable UUIDs *in addition to* server-side ownership checks.
2. **Protect session cookies:** Always emit `HttpOnly` (blocks JavaScript `document.cookie` theft during XSS), `Secure` (TLS-only transport), and `SameSite=Lax` or `Strict` (mitigates cross-site request forgery).

---

## Cryptographic Failures & Exposed Artifacts

The Sensitive Data Exposure lab demonstrates why storing database backups inside the web root or relying on fast, unsalted digests creates trivial credential recovery paths. Static files such as `/assets/webapp.db` served directly by the web server bypass application authentication completely, and legacy `MD5`/`SHA-1` hashes crack in seconds against modern GPU wordlists.

```bash
# Inspecting a lab SQLite schema during triage (authorized sandbox only)
$ sqlite3 webapp.db "SELECT username, substr(password, 1, 16) || '...' FROM users;"
admin|0d4c1f7e9a32b814...
guest|5f4dcc3b5aa765d6...
```

Production fixes are straightforward: move backups and `.sqlite`/`.sql` artifacts outside the public web root, enforce `TLS 1.2+` with HSTS on all endpoints, and hash passwords exclusively with memory-hard algorithms like **Argon2id** (or **bcrypt** with a work factor of 12+) using unique per-user salts.

---

## Injection Boundaries: SQL, OS Commands, and XXE

Injection happens whenever untrusted data is concatenated into an interpreter's grammar—SQL statements, `/bin/sh` commands, or XML document type definitions (DTDs). In the XXE module, an XML endpoint parses uploaded XML with external entity expansion enabled, letting a `<!DOCTYPE>` block read local server files:

```xml
<!-- Vulnerable XML payload handled by an unhardened parser -->
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE note [
  <!ENTITY lab_info SYSTEM "file:///etc/hostname">
]>
<contact><name>&lab_info;</name></contact>
```

Instead of filtering keywords like `SYSTEM` or `SELECT` with regexes, disable the dangerous interpreter features at the parser/driver layer:

```python
# Safe XML parsing in Python using defusedxml (blocks DTD & external entities)
from defusedxml import ElementTree as SafeET
from defusedxml.common import DTDForbidden

def parse_contact_xml(raw_xml: bytes) -> str:
    try:
        root = SafeET.fromstring(raw_xml)
    except DTDForbidden as exc:
        raise ValueError("XML DTDs and external entities are prohibited") from exc
    return root.findtext("name", default="").strip()
```

For SQL and OS commands, the exact same principle applies: use parameterized SQL queries (`cursor.execute("SELECT ... WHERE id = %s", (user_id,))`) and pass command arguments as a list with `shell=False` in Python's `subprocess.run`.

---

## Cross-Site Scripting & Context-Aware Encoding

Stored and reflected XSS occur when user-controlled text is rendered directly into an HTML DOM context without escaping `<`, `>`, `"`, `'`, and `&`. Even after fixing template auto-escaping, defense-in-depth requires a strict `Content-Security-Policy` (CSP) header so inline `<script>` tags and arbitrary external script origins cannot execute if an encoding edge case slips into a template:

```http
HTTP/1.1 200 OK
Content-Type: text/html; charset=UTF-8
Content-Security-Policy: default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'
X-Content-Type-Options: nosniff
```

Never place untrusted strings inside dangerous sinks such as `innerHTML`, `eval()`, or `javascript:` URLs; use `textContent` on the client and strict URL scheme allowlists (`https://`, `http://`).

---

## Triage Summary Matrix

| Vulnerability Class | Triage Signal | Durable Fix |
|---|---|---|
| **Broken Access Control** | Sequential IDs return foreign data | Enforce `owner_id == session.user_id` server-side |
| **Cryptographic Failures** | Exposed `.db`/`.bak` files or raw MD5 | Keep artifacts out of webroot; use Argon2id |
| **SQL / Command Injection** | Quotes or `;` alter query/shell behavior | Parameterized queries; `subprocess` arg lists |
| **XXE** | `<!ENTITY ... SYSTEM>` resolved in output | Disable DTDs & external entities (`defusedxml`) |
| **XSS** | Unescaped `<script>` or event attributes | Context-aware auto-escaping + strict CSP |

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
