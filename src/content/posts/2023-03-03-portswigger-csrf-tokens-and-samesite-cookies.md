---
title: "PortSwigger Academy — CSRF Defense with Synchronizer Tokens & SameSite"
description: "Why browsers attach ambient session cookies on cross-site requests and how SameSite cookies, Origin validation, and cryptographic CSRF tokens prevent forged state changes."
pubDate: "2023-03-03"
slug: "portswigger-csrf-tokens-and-samesite-cookies"
category: "Web"
series: "portswigger"
seriesOrder: 3
difficulty: "Beginner"
tags: ["portswigger", "web", "csrf", "cookies-sessions", "http", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — CSRF Defense with Synchronizer Tokens & SameSite**, focusing on **Cross-site ambient cookie behavior and state-changing request verification** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## 1. Core Concept & Architecture

Why browsers attach ambient session cookies on cross-site requests and how SameSite cookies, Origin validation, and cryptographic CSRF tokens prevent forged state changes.

### Why This Matters in Practice
State-changing endpoints that rely solely on ambient cookies without verifying an unpredictable per-session token or Fetch Metadata headers accept cross-origin form submissions.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Cross-site ambient cookie behavior and state-changing request verification |
| **Difficulty** | Beginner |
| **Key Tags** | `#portswigger` · `#web` · `#csrf` · `#cookies-sessions` · `#http` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```http
Set-Cookie: session=opaque_id; Path=/; Secure; HttpOnly; SameSite=Lax

# Server-side check using Fetch Metadata + CSRF token
Sec-Fetch-Site: same-origin
X-CSRF-Token: <HMAC-signed per-session token>
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Set SameSite=Lax or Strict on all authentication cookies.
- **Check:** Require synchronizer CSRF tokens on all POST/PUT/DELETE endpoints.
- **Check:** Check Sec-Fetch-Site and Origin headers on state-mutating API routes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)
