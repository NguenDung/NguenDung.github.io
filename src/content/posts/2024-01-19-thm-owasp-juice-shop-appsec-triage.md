---
title: "TryHackMe — OWASP Juice Shop: Mapping Modern SPA & API Vulnerabilities"
description: "Reviewing classic OWASP Top 10 flaws inside an Angular/Node.js SPA: login SQLi, basket IDOR, DOM XSS, and exposed `/ftp` backups."
pubDate: "2024-01-19"
slug: "thm-owasp-juice-shop-appsec-triage"
category: "Web"
series: "tryhackme"
seriesOrder: 27
difficulty: "Beginner"
tags: ["tryhackme","web","sql-injection","xss","idor"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **TryHackMe — OWASP Juice Shop: Mapping Modern SPA & API Vulnerabilities**, focusing on **Full-stack SPA + REST API security auditing across auth, client-side routing, and file endpoints** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## 1. Overview & Security Context

Reviewing classic OWASP Top 10 flaws inside an Angular/Node.js SPA: login SQLi, basket IDOR, DOM XSS, and exposed `/ftp` backups.

### Root Cause & Core Principle
Single-page apps often hide routes only in client-side JavaScript while leaving backend REST endpoints and static directories unprotected.

| Field | Detail |
|---|---|
| **Core Focus** | Full-stack SPA + REST API security auditing across auth, client-side routing, and file endpoints |
| **Difficulty** | Beginner |
| **Category** | Web |
| **Tags** | `#tryhackme` · `#web` · `#sql-injection` · `#xss` · `#idor` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```javascript
// Safe Sequelize parameterized lookup instead of raw string interpolation
const user = await UserModel.findOne({ where: { email: req.body.email } });
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Treat client-side route guards strictly as UX—enforce every permission check on backend API routes.
- **Action:** Use ORM parameterization and strict input validation schemas (Zod/Joi) on every JSON body.
- **Action:** Disable directory listings and remove backup/debug files from static asset directories.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
