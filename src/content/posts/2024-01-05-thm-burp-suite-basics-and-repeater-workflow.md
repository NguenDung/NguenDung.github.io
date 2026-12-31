---
title: "TryHackMe — Burp Suite Basics: Proxy, Repeater & Safe Scope Discipline"
description: "Setting up clean target scope rules, isolating test traffic, and using Repeater + Comparer to verify web authorization boundaries."
pubDate: "2024-01-05"
slug: "thm-burp-suite-basics-and-repeater-workflow"
category: "Web"
series: "tryhackme"
seriesOrder: 26
difficulty: "Beginner"
tags: ["tryhackme","web","burp-suite","http","recon"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **TryHackMe — Burp Suite Basics: Proxy, Repeater & Safe Scope Discipline**, focusing on **Target scope hygiene, HTTP request/response diffing, and controlled security testing** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## 1. Overview & Security Context

Setting up clean target scope rules, isolating test traffic, and using Repeater + Comparer to verify web authorization boundaries.

### Root Cause & Core Principle
Unscoped intercepting proxies risk testing out-of-scope third-party domains and cluttering findings with background browser noise.

| Field | Detail |
|---|---|
| **Core Focus** | Target scope hygiene, HTTP request/response diffing, and controlled security testing |
| **Difficulty** | Beginner |
| **Category** | Web |
| **Tags** | `#tryhackme` · `#web` · `#burp-suite` · `#http` · `#recon` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```http
GET /api/v1/profile HTTP/1.1
Host: lab.internal
Authorization: Bearer <scoped-test-token>
Accept: application/json
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Define strict Target Scope allowlists and enable "Drop all out-of-scope requests" before testing.
- **Action:** Use Repeater and Comparer to verify authorization diffs between low-privilege and admin tokens.
- **Action:** Export sanitized HTTP evidence (redacting real secrets) for reproducible bug reports.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
