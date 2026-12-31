---
title: "picoCTF 2024 — Web Gauntlet & CSP Filter Bypass Lessons"
description: "Understanding why keyword blocklists fail in SQL/JS contexts and how parameterized APIs + strict nonces replace brittle regex filters."
pubDate: "2026-11-10"
slug: "picoctf-2024-elements-and-csp-script-gadgets"
category: "Web"
series: "picoctf"
seriesOrder: 91
difficulty: "Advanced"
tags: ["picoctf","web","xss","prototype-pollution","http"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2024 — Web Gauntlet & CSP Filter Bypass Lessons**, focusing on **Blocklist evasion mechanics, alternative syntax equivalence, and architectural input handling** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## 1. Overview & Security Context

Understanding why keyword blocklists fail in SQL/JS contexts and how parameterized APIs + strict nonces replace brittle regex filters.

### Root Cause & Core Principle
String denylists cannot enumerate every valid SQL concatenation, comment syntax, or JavaScript expression form.

| Field | Detail |
|---|---|
| **Core Focus** | Blocklist evasion mechanics, alternative syntax equivalence, and architectural input handling |
| **Difficulty** | Advanced |
| **Category** | Web |
| **Tags** | `#picoctf` · `#web` · `#xss` · `#prototype-pollution` · `#http` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```sql
-- Parameterized query separates SQL syntax from user-supplied credentials completely
SELECT id, username FROM users WHERE username = ? AND password_hash = ?;
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Use parameterized queries and prepared statements instead of keyword blacklists.
- **Action:** Avoid reflecting raw error messages or SQL query fragments back to clients.
- **Action:** Pair strict CSP nonces with context-aware template auto-escaping.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
