---
title: "TryHackMe — JWT Security: Algorithm Pinning, `kid` Hygiene & Key Rotation"
description: "Defending JSON Web Token verifiers against `alg: none`, RS256→HS256 key confusion, and path traversal inside `kid` headers."
pubDate: "2024-05-01"
slug: "thm-jwt-security-room-algorithm-and-jwk-audit"
category: "Web"
series: "tryhackme"
seriesOrder: 35
difficulty: "Intermediate"
tags: ["tryhackme","web","jwt","auth-bypass","api-security"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **TryHackMe — JWT Security: Algorithm Pinning, `kid` Hygiene & Key Rotation**, focusing on **Explicit algorithm pinning, strict `kid` allowlisting, and short token lifetimes** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## 1. Overview & Security Context

Defending JSON Web Token verifiers against `alg: none`, RS256→HS256 key confusion, and path traversal inside `kid` headers.

### Root Cause & Core Principle
Trusting the unverified JWT header `alg` or `jwk`/`jku` URLs lets attackers forge valid signatures or read arbitrary files via `kid`.

| Field | Detail |
|---|---|
| **Core Focus** | Explicit algorithm pinning, strict `kid` allowlisting, and short token lifetimes |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#tryhackme` · `#web` · `#jwt` · `#auth-bypass` · `#api-security` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Always pin expected algorithms explicitly and validate issuer + audience
import jwt
claims = jwt.decode(
    token,
    PUBLIC_KEY,
    algorithms=["RS256"],
    issuer="https://auth.example.com",
    audience="api.example.com",
)
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Hardcode allowed verification algorithms (`algorithms=["RS256"]` or `["EdDSA"]`); never trust token `alg`.
- **Action:** Ignore inline `jwk`/`jku` headers from untrusted tokens and validate `kid` against an in-memory key map.
- **Action:** Use short access-token TTLs (5–15 min) with revocable HttpOnly refresh tokens.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
