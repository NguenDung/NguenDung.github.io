---
title: "PortSwigger Academy — OAuth 2.0 & OIDC Hardening (PKCE, State, Redirects)"
description: "Eliminating authorization code interception, account-linking CSRF, and open redirect leaks with exact redirect URI matching, state nonces, and PKCE."
pubDate: "2023-11-28"
slug: "portswigger-oauth2-pkce-state-and-redirect-hygiene"
category: "Web"
series: "portswigger"
seriesOrder: 15
difficulty: "Advanced"
tags: ["portswigger", "web", "oauth2", "auth-bypass", "api-security", "csrf", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — OAuth 2.0 & OIDC Hardening (PKCE, State, Redirects)**, focusing on **OAuth 2.0 Authorization Code flow invariants and redirect URI matching** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Core Concept & Architecture

Eliminating authorization code interception, account-linking CSRF, and open redirect leaks with exact redirect URI matching, state nonces, and PKCE.

### Why This Matters in Practice
Wildcard redirect_uri validation, missing state parameters, and implicit grant tokens in URL fragments allow cross-site code leakage and login CSRF.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | OAuth 2.0 Authorization Code flow invariants and redirect URI matching |
| **Difficulty** | Advanced |
| **Key Tags** | `#portswigger` · `#web` · `#oauth2` · `#auth-bypass` · `#api-security` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```typescript
// Require exact string match on redirect_uri + S256 PKCE code_challenge
const REGISTERED_CALLBACKS = new Set(['https://app.example.com/auth/callback']);
if (!REGISTERED_CALLBACKS.has(req.query.redirect_uri)) {
  return res.status(400).json({ error: 'invalid_redirect_uri' });
}
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Enforce Authorization Code Flow with PKCE (S256) for all public and confidential clients.
- **Check:** Validate redirect_uri with exact byte-for-byte string equality.
- **Check:** Bind cryptographic state and nonce values to the user browser session.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)
