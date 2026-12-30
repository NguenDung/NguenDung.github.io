---
title: "TryHackMe — HTTP Proxy Inspection with Burp Suite Repeater & Comparer"
description: "Using Burp Suite Proxy, Target Scope, Repeater, and Comparer cleanly to verify authorization checks, security headers, and input validation during web audits."
pubDate: "2024-04-17"
slug: "thm-http-proxy-and-burp-repeater-workflow"
category: "Web"
series: "tryhackme"
seriesOrder: 19
difficulty: "Beginner"
tags: ["tryhackme", "web", "burp-suite", "http", "api-security"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **TryHackMe — HTTP Proxy Inspection with Burp Suite Repeater & Comparer**, breaking down **Scoped HTTP inspection, response diffing, and header verification** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/suisei/chibi.gif)

---

## 1. Overview & Technical Context

Using Burp Suite Proxy, Target Scope, Repeater, and Comparer cleanly to verify authorization checks, security headers, and input validation during web audits.

### Root Cause & Security Principle
Browser UI flows hide raw JSON bodies, cookies, and security headers that an intercepting proxy makes transparent for systematic testing.

| Field | Detail |
|---|---|
| **Core Focus** | Scoped HTTP inspection, response diffing, and header verification |
| **Difficulty** | Beginner |
| **Tags** | `#tryhackme` · `#web` · `#burp-suite` · `#http` · `#api-security` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```text
# Clean Web Audit Checklist inside Burp Suite
1. Add only authorized target hostnames to Target -> Scope.
2. Inspect response headers: CSP, HSTS, X-Content-Type-Options, Set-Cookie flags.
3. Send sensitive API calls to Repeater and compare authenticated vs unauthenticated responses.
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Always lock Burp Target Scope strictly to authorized lab or engagement hosts.
- **Action:** Use Comparer to verify uniform error responses across authentication endpoints.
- **Action:** Audit both browser requests and background XHR/fetch API calls.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
