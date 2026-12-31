---
title: "PortSwigger — HTTP Host Header Attacks: Password Reset & Cache Defense"
description: "Why trusting `Host` or `X-Forwarded-Host` when generating password-reset links lets attackers hijack reset tokens, and how to configure canonical base URLs."
pubDate: "2024-07-18"
slug: "portswigger-http-host-header-poisoning-defense"
category: "Web"
series: "portswigger"
seriesOrder: 24
difficulty: "Intermediate"
tags: ["portswigger","web","http","cache-poisoning","auth-bypass"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **PortSwigger — HTTP Host Header Attacks: Password Reset & Cache Defense**, focusing on **Canonical server-configured base URLs and rejecting spoofed `X-Forwarded-Host` headers** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## 1. Overview & Security Context

Why trusting `Host` or `X-Forwarded-Host` when generating password-reset links lets attackers hijack reset tokens, and how to configure canonical base URLs.

### Root Cause & Core Principle
Building absolute links from the incoming `Host` or `X-Forwarded-Host` header redirects password-reset tokens to attacker-controlled domains.

| Field | Detail |
|---|---|
| **Core Focus** | Canonical server-configured base URLs and rejecting spoofed `X-Forwarded-Host` headers |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#portswigger` · `#web` · `#http` · `#cache-poisoning` · `#auth-bypass` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Always build security-critical links from an immutable server config, never request.host
CANONICAL_BASE = os.environ["CANONICAL_SITE_URL"] # e.g. https://app.example.com
reset_link = f"{CANONICAL_BASE}/reset-password?token={token}"
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Generate password-reset, magic-link, and OAuth redirect URLs strictly from a static configured origin.
- **Action:** Configure reverse proxies/load balancers to validate `Host` against an explicit domain allowlist.
- **Action:** Strip untrusted `X-Forwarded-Host` headers at the edge proxy.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
