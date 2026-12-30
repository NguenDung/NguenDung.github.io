---
title: "picoCTF — findme: Tracing Multi-Hop HTTP 302 Redirect Chains"
description: "Using curl -i and browser Network preserve-log mode to inspect intermediate HTTP 302 responses and query parameters that disappear after redirect."
pubDate: "2023-03-10"
slug: "picoctf-2023-findme-redirects"
category: "Web"
series: "picoctf"
seriesOrder: 79
difficulty: "Beginner"
tags: ["picoctf", "web", "http", "burp-suite", "recon"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **picoCTF — findme: Tracing Multi-Hop HTTP 302 Redirect Chains**, breaking down **HTTP 3xx redirect inspection and URL-encoded Base64 tokens** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## 1. Overview & Technical Context

Using curl -i and browser Network preserve-log mode to inspect intermediate HTTP 302 responses and query parameters that disappear after redirect.

### Root Cause & Security Principle
Browsers automatically follow 302 redirects in milliseconds, hiding intermediate Location headers and query tokens unless network logging is preserved.

| Field | Detail |
|---|---|
| **Core Focus** | HTTP 3xx redirect inspection and URL-encoded Base64 tokens |
| **Difficulty** | Beginner |
| **Tags** | `#picoctf` · `#web` · `#http` · `#burp-suite` · `#recon` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```bash
# Follow redirects while printing every intermediate HTTP response header
curl -s -D - -o /dev/null -L http://target.example/next-page | grep -iE '^(HTTP/|Location:)'
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Enable "Preserve log" in DevTools or inspect History in Burp Proxy to see 302 hops.
- **Action:** Never place bearer tokens or sensitive data in URL query parameters that end up in logs.
- **Action:** Validate all redirect destinations against a strict relative-path allow-list.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/markdown/suii.gif)
