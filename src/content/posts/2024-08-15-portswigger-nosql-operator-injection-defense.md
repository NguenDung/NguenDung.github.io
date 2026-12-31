---
title: "PortSwigger — NoSQL Injection: Operator Filtering & Schema Validation"
description: "Stopping MongoDB `$ne`/`$regex` query operator injection and `$where` JavaScript evaluation using strict runtime type schemas."
pubDate: "2024-08-15"
slug: "portswigger-nosql-operator-injection-defense"
category: "Web"
series: "portswigger"
seriesOrder: 26
difficulty: "Intermediate"
tags: ["portswigger","web","nosql-injection","auth-bypass","api-security"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **PortSwigger — NoSQL Injection: Operator Filtering & Schema Validation**, focusing on **Type-enforcing string inputs (`typeof === "string"`) and disabling `$where` JS execution** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## 1. Overview & Security Context

Stopping MongoDB `$ne`/`$regex` query operator injection and `$where` JavaScript evaluation using strict runtime type schemas.

### Root Cause & Core Principle
Passing parsed JSON objects directly into MongoDB `.find({ user: req.body.user })` lets attackers supply `{"$ne": ""}` instead of a string.

| Field | Detail |
|---|---|
| **Core Focus** | Type-enforcing string inputs (`typeof === "string"`) and disabling `$where` JS execution |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#portswigger` · `#web` · `#nosql-injection` · `#auth-bypass` · `#api-security` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```typescript
// Enforce primitive string types strictly with Zod before hitting MongoDB
import { z } from 'zod';
const LoginSchema = z.object({ username: z.string().min(1).max(64), password: z.string().min(1).max(128) });
const { username, password } = LoginSchema.parse(req.body);
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Validate every request field with a strict schema (Zod/Pydantic) asserting exact primitive types.
- **Action:** Reject keys starting with `$` or containing `.` in untrusted JSON payloads.
- **Action:** Disable server-side JavaScript (`javascriptEnabled: false`) in MongoDB unless strictly required.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
