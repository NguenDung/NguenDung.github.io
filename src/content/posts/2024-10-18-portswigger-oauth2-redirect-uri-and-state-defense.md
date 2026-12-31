---
title: "PortSwigger — OAuth 2.0 Security: Strict `redirect_uri`, PKCE & `state`"
description: "Stopping authorization-code theft and account-linking CSRF with exact `redirect_uri` matching, mandatory PKCE (`S256`), and bound `state` tokens."
pubDate: "2024-10-18"
slug: "portswigger-oauth2-redirect-uri-and-state-defense"
category: "Web"
series: "portswigger"
seriesOrder: 31
difficulty: "Advanced"
tags: ["portswigger","web","oauth2","csrf","auth-bypass"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **PortSwigger — OAuth 2.0 Security: Strict `redirect_uri`, PKCE & `state`**, focusing on **Exact `redirect_uri` equality, PKCE S256 code-challenge enforcement, and CSRF `state` binding** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## 1. Overview & Security Context

Stopping authorization-code theft and account-linking CSRF with exact `redirect_uri` matching, mandatory PKCE (`S256`), and bound `state` tokens.

### Root Cause & Core Principle
Prefix-matched `redirect_uri` rules combined with open redirects leak authorization codes via `Referer` or direct redirects, while missing `state` allows forced account linking.

| Field | Detail |
|---|---|
| **Core Focus** | Exact `redirect_uri` equality, PKCE S256 code-challenge enforcement, and CSRF `state` binding |
| **Difficulty** | Advanced |
| **Category** | Web |
| **Tags** | `#portswigger` · `#web` · `#oauth2` · `#csrf` · `#auth-bypass` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Enforce exact redirect_uri match (never prefix/wildcard) + mandatory PKCE S256
assert req.redirect_uri in client.exact_registered_redirect_uris
assert req.code_challenge_method == "S256" and len(req.code_challenge) >= 43
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Require exact byte-for-byte `redirect_uri` matching—never allow wildcards or path-prefix matches.
- **Action:** Mandate PKCE (`S256`) on all OAuth 2.0 clients (public and confidential) per OAuth 2.1.
- **Action:** Bind a high-entropy `state` nonce to the user’s HttpOnly session cookie to prevent login/linking CSRF.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
