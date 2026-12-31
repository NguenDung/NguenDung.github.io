---
title: "PortSwigger — Clickjacking (UI Redressing): `frame-ancestors` & SameSite"
description: "Blocking invisible iframe overlays with CSP `frame-ancestors` and `X-Frame-Options` instead of bypassable JavaScript frame-busters."
pubDate: "2024-08-01"
slug: "portswigger-clickjacking-frame-ancestors-defense"
category: "Web"
series: "portswigger"
seriesOrder: 25
difficulty: "Beginner"
tags: ["portswigger","web","http","csrf","xss"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **PortSwigger — Clickjacking (UI Redressing): `frame-ancestors` & SameSite**, focusing on **CSP `frame-ancestors 'none'`, `X-Frame-Options: DENY`, and SameSite cookie protection** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Overview & Security Context

Blocking invisible iframe overlays with CSP `frame-ancestors` and `X-Frame-Options` instead of bypassable JavaScript frame-busters.

### Root Cause & Core Principle
Pages without framing restrictions can be embedded transparently inside attacker sites so victim clicks trigger unintended account actions.

| Field | Detail |
|---|---|
| **Core Focus** | CSP `frame-ancestors 'none'`, `X-Frame-Options: DENY`, and SameSite cookie protection |
| **Difficulty** | Beginner |
| **Category** | Web |
| **Tags** | `#portswigger` · `#web` · `#http` · `#csrf` · `#xss` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```http
Content-Security-Policy: frame-ancestors 'none'
X-Frame-Options: DENY
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Send `Content-Security-Policy: frame-ancestors 'none'` (or an explicit allowlist) on every authenticated response.
- **Action:** Include `X-Frame-Options: DENY` for legacy browser compatibility.
- **Action:** Never rely on JS `top !== self` frame-busters, which `<iframe sandbox>` easily neutralizes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
