---
title: "picoCTF 2025 — Cookie Monster Secret Recipe: Client-Side State Integrity"
description: "Inspecting Base64/URL-encoded cookies in DevTools and curl, and why client-stored session state must be cryptographically signed."
pubDate: "2026-06-10"
slug: "picoctf-2025-cookie-monster-jwt-and-session-audit"
category: "Web"
series: "picoctf"
seriesOrder: 107
difficulty: "Beginner"
tags: ["picoctf","web","cookies-sessions","encoding","http"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2025 — Cookie Monster Secret Recipe: Client-Side State Integrity**, focusing on **HTTP Set-Cookie decoding, unsigned client state flaws, and HMAC-signed session cookies** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## 1. Overview & Security Context

Inspecting Base64/URL-encoded cookies in DevTools and curl, and why client-stored session state must be cryptographically signed.

### Root Cause & Core Principle
Encoding session attributes in Base64 inside browser cookies provides zero integrity or confidentiality because anyone can decode and tamper with the value.

| Field | Detail |
|---|---|
| **Core Focus** | HTTP Set-Cookie decoding, unsigned client state flaws, and HMAC-signed session cookies |
| **Difficulty** | Beginner |
| **Category** | Web |
| **Tags** | `#picoctf` · `#web` · `#cookies-sessions` · `#encoding` · `#http` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Inspect Set-Cookie headers cleanly with curl without executing page scripts
curl -sSI https://lab.example/login | grep -i "^set-cookie:"
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Sign or encrypt session cookies server-side using HMAC-SHA256 or opaque random session IDs.
- **Action:** Always set `HttpOnly`, `Secure`, and `SameSite=Lax` flags on authentication cookies.
- **Action:** Never store authorization flags (`isAdmin=true`) directly in unsigned client cookies.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
