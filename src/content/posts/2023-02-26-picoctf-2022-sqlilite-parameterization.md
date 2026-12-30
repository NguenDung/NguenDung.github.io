---
title: "picoCTF — SQLiLite: Diagnosing Unparameterized SQLite Login Queries"
description: "Analyzing how string-interpolated SQLite login clauses fail and rewriting the authentication handler cleanly with parameterized bindings and password hashing."
pubDate: "2023-02-26"
slug: "picoctf-2022-sqlilite-parameterization"
category: "Web"
series: "picoctf"
seriesOrder: 78
difficulty: "Beginner"
tags: ["picoctf", "web", "sql-injection", "auth-bypass", "ctf"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **picoCTF — SQLiLite: Diagnosing Unparameterized SQLite Login Queries**, breaking down **SQLite query parameterization and constant-time password verification** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## 1. Overview & Technical Context

Analyzing how string-interpolated SQLite login clauses fail and rewriting the authentication handler cleanly with parameterized bindings and password hashing.

### Root Cause & Security Principle
Interpolating username and password inputs directly into SQL WHERE clauses lets malformed quote characters short-circuit authentication.

| Field | Detail |
|---|---|
| **Core Focus** | SQLite query parameterization and constant-time password verification |
| **Difficulty** | Beginner |
| **Tags** | `#picoctf` · `#web` · `#sql-injection` · `#auth-bypass` · `#ctf` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```python
import sqlite3, hmac, hashlib

def verify_login(conn: sqlite3.Connection, username: str, password: str) -> bool:
    row = conn.execute(
        "SELECT salt, pw_hash FROM users WHERE username = ?", (username,)
    ).fetchone()
    if not row:
        return False
    digest = hashlib.scrypt(password.encode(), salt=row[0], n=16384, r=8, p=1)
    return hmac.compare_digest(digest, row[1])
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Always bind parameters with `?` placeholders in sqlite3 queries.
- **Action:** Hash passwords with Argon2id or scrypt and verify using hmac.compare_digest.
- **Action:** Never return raw SQL error messages in HTTP responses.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
