---
title: "PortSwigger — API Testing: Mass Assignment & OpenAPI Exposure Hygiene"
description: "Preventing unauthorized field updates (`role`, `isAdmin`, `discount`) via explicit DTO allowlists and restricting internal Swagger/OpenAPI endpoints."
pubDate: "2024-10-04"
slug: "portswigger-api-testing-mass-assignment-and-docs"
category: "Web"
series: "portswigger"
seriesOrder: 30
difficulty: "Intermediate"
tags: ["portswigger","web","api-security","auth-bypass","recon"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **PortSwigger — API Testing: Mass Assignment & OpenAPI Exposure Hygiene**, focusing on **Explicit field allowlisting (DTOs) and server-side parameter pollution defense** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Overview & Security Context

Preventing unauthorized field updates (`role`, `isAdmin`, `discount`) via explicit DTO allowlists and restricting internal Swagger/OpenAPI endpoints.

### Root Cause & Core Principle
Binding raw JSON request bodies directly onto ORM database models lets callers overwrite privileged attributes not shown in the frontend UI.

| Field | Detail |
|---|---|
| **Core Focus** | Explicit field allowlisting (DTOs) and server-side parameter pollution defense |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#portswigger` · `#web` · `#api-security` · `#auth-bypass` · `#recon` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```typescript
// Explicitly pick only user-editable fields instead of spreading req.body into DB update
const { displayName, bio } = ProfilePatchSchema.parse(req.body);
await db.users.update({ where: { id: ctx.userId }, data: { displayName, bio } });
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Define strict input DTO schemas that strip unknown properties (`z.object(...).strict()`).
- **Action:** Protect internal Swagger/OpenAPI documentation behind authentication or internal networks.
- **Action:** Test every PATCH/PUT endpoint for hidden privileged columns and HTTP method overrides.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
