---
title: "PortSwigger Academy — JWT Signature Verification & Key Management"
description: "Preventing alg:none acceptance, HS256/RS256 key confusion, and untrusted jwk/kid header injection when validating JSON Web Tokens."
pubDate: "2023-11-04"
slug: "portswigger-jwt-signature-verification-and-kid-safety"
category: "Web"
series: "portswigger"
seriesOrder: 13
difficulty: "Intermediate"
tags: ["portswigger", "web", "jwt", "auth-bypass", "crypto", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — JWT Signature Verification & Key Management**, focusing on **JWT header trust boundaries and pinned verification algorithms** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Core Concept & Architecture

Preventing alg:none acceptance, HS256/RS256 key confusion, and untrusted jwk/kid header injection when validating JSON Web Tokens.

### Why This Matters in Practice
Allowing the untrusted JWT header to dictate the verification algorithm or fetch arbitrary public keys via jku/jwk/kid lets forged tokens pass signature checks.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | JWT header trust boundaries and pinned verification algorithms |
| **Difficulty** | Intermediate |
| **Key Tags** | `#portswigger` · `#web` · `#jwt` · `#auth-bypass` · `#crypto` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```typescript
import { jwtVerify } from 'jose';

// Always pin allowed algorithms and verify against server-controlled keys
export async function verifySessionJwt(token: string, publicKey: CryptoKey) {
  const { payload } = await jwtVerify(token, publicKey, {
    algorithms: ['EdDSA'],
    issuer: 'https://auth.example.com',
    audience: 'api.example.com',
  });
  return payload;
}
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Hardcode the expected cryptographic algorithm list in the verification call.
- **Check:** Never honor embedded jwk or external jku URLs from untrusted tokens.
- **Check:** Validate kid against a strict allow-list map of known server keys and enforce short exp lifetimes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
