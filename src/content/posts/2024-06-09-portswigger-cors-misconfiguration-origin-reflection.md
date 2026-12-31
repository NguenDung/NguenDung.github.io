---
title: "PortSwigger — CORS Misconfigurations: Exact Origin Allowlists & `null` Trap"
description: "Why reflecting arbitrary `Origin` headers or trusting `Origin: null` with `Access-Control-Allow-Credentials: true` leaks authenticated JSON APIs."
pubDate: "2024-06-09"
slug: "portswigger-cors-misconfiguration-origin-reflection"
category: "Web"
series: "portswigger"
seriesOrder: 21
difficulty: "Intermediate"
tags: ["portswigger","web","http","csrf","api-security"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **PortSwigger — CORS Misconfigurations: Exact Origin Allowlists & `null` Trap**, focusing on **Strict exact-match CORS origin allowlists and rejecting `null` origin with credentials** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Overview & Security Context

Why reflecting arbitrary `Origin` headers or trusting `Origin: null` with `Access-Control-Allow-Credentials: true` leaks authenticated JSON APIs.

### Root Cause & Core Principle
Weak prefix/suffix regexes (`example.com.attacker.net`) or trusting `Origin: null` (triggered from sandboxed iframes) lets cross-site pages read private authenticated responses.

| Field | Detail |
|---|---|
| **Core Focus** | Strict exact-match CORS origin allowlists and rejecting `null` origin with credentials |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#portswigger` · `#web` · `#http` · `#csrf` · `#api-security` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```typescript
// Strict Set-based exact origin check — never regex-suffix or reflect blindly
const ALLOWED_ORIGINS = new Set(['https://nguendung.github.io']);
const origin = req.headers.get('Origin') || '';
if (ALLOWED_ORIGINS.has(origin)) {
  res.headers.set('Access-Control-Allow-Origin', origin);
  res.headers.set('Vary', 'Origin');
}
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Match `Origin` strictly against a fixed `Set` of exact scheme+host+port strings.
- **Action:** Never allow `Origin: null` alongside `Access-Control-Allow-Credentials: true`.
- **Action:** Always send `Vary: Origin` so intermediate CDNs never cache cross-origin headers improperly.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
