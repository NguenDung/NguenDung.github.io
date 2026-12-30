---
title: "PortSwigger Academy — XSS Contexts, Output Encoding & CSP Hardening"
description: "Mapping reflected, stored, and DOM sinks in modern web apps and applying context-aware encoding alongside strict nonce-based Content Security Policy."
pubDate: "2023-02-18"
slug: "portswigger-xss-context-encoding-and-csp"
category: "Web"
series: "portswigger"
seriesOrder: 2
difficulty: "Beginner"
tags: ["portswigger", "web", "xss", "http", "burp-suite", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — XSS Contexts, Output Encoding & CSP Hardening**, focusing on **Browser HTML/attribute/JS parsing contexts and DOM sanitization** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Core Concept & Architecture

Mapping reflected, stored, and DOM sinks in modern web apps and applying context-aware encoding alongside strict nonce-based Content Security Policy.

### Why This Matters in Practice
Rendering untrusted strings inside HTML body, attribute, URL, or JavaScript contexts without context-specific escaping lets browsers interpret text as executable markup.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Browser HTML/attribute/JS parsing contexts and DOM sanitization |
| **Difficulty** | Beginner |
| **Key Tags** | `#portswigger` · `#web` · `#xss` · `#http` · `#burp-suite` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```javascript
// Prefer textContent over innerHTML for plain user data
const labelEl = document.getElementById('search-term');
labelEl.textContent = new URLSearchParams(location.search).get('q') || '';

// Strict HTTP response header defense-in-depth
// Content-Security-Policy: default-src 'self'; script-src 'nonce-<random>'; object-src 'none'; base-uri 'self'
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Use auto-escaping template engines and avoid dangerous DOM sinks like innerHTML.
- **Check:** Deploy strict nonce-based Content-Security-Policy and set HttpOnly on session cookies.
- **Check:** Validate redirect and link URLs strictly to http: or https: schemes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
