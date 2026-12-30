---
title: "PortSwigger Academy — Authentication Flows, MFA & Brute-Force Controls"
description: "Designing resilient login, password reset, and multi-factor authentication pipelines that resist username enumeration, credential stuffing, and MFA state skipping."
pubDate: "2023-05-01"
slug: "portswigger-authentication-mfa-and-rate-limiting"
category: "Web"
series: "portswigger"
seriesOrder: 7
difficulty: "Beginner"
tags: ["portswigger", "web", "auth-bypass", "cookies-sessions", "burp-suite", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — Authentication Flows, MFA & Brute-Force Controls**, focusing on **Account enumeration, password reset tokens, and multi-step session state** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## 1. Core Concept & Architecture

Designing resilient login, password reset, and multi-factor authentication pipelines that resist username enumeration, credential stuffing, and MFA state skipping.

### Why This Matters in Practice
Inconsistent error messages, unthrottled verification endpoints, and client-controlled MFA workflow cookies weaken authentication guarantees.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Account enumeration, password reset tokens, and multi-step session state |
| **Difficulty** | Beginner |
| **Key Tags** | `#portswigger` · `#web` · `#auth-bypass` · `#cookies-sessions` · `#burp-suite` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```typescript
// Bind MFA verification to a server-side pending state, never a client cookie flag
if (session.stage !== 'MFA_VERIFIED') {
  return new Response('MFA required', { status: 403 });
}
// Use uniform timing and generic failure messages on login
return new Response('Invalid credentials', { status: 401 });
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Return identical status codes and messages for unknown users and wrong passwords.
- **Check:** Rate-limit login, OTP, and password-reset endpoints by account and subnet.
- **Check:** Prefer WebAuthn/Passkeys or TOTP with short expiry and single-use recovery codes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
