---
title: "PortSwigger Academy — Web Cache Poisoning & Unkeyed Header Hygiene"
description: "Preventing shared CDN caches from serving corrupted responses by auditing unkeyed headers (X-Forwarded-Host, X-Original-URL) and Vary rules."
pubDate: "2024-02-08"
slug: "portswigger-web-cache-poisoning-and-key-hygiene"
category: "Web"
series: "portswigger"
seriesOrder: 19
difficulty: "Advanced"
tags: ["portswigger", "web", "cache-poisoning", "http", "burp-suite", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — Web Cache Poisoning & Unkeyed Header Hygiene**, focusing on **CDN cache keys vs unkeyed HTTP inputs reflected in cached responses** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## 1. Core Concept & Architecture

Preventing shared CDN caches from serving corrupted responses by auditing unkeyed headers (X-Forwarded-Host, X-Original-URL) and Vary rules.

### Why This Matters in Practice
Reflecting unkeyed headers like X-Forwarded-Host into absolute asset URLs on cacheable pages allows a single crafted request to poison responses for all visitors.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | CDN cache keys vs unkeyed HTTP inputs reflected in cached responses |
| **Difficulty** | Advanced |
| **Key Tags** | `#portswigger` · `#web` · `#cache-poisoning` · `#http` · `#burp-suite` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```nginx
# Ignore untrusted forwarding headers from external clients at the edge
proxy_set_header Host $host;
proxy_set_header X-Forwarded-Host "";
proxy_set_header X-Original-URL "";
add_header Cache-Control "public, max-age=300" always;
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Never build canonical or script URLs from unvalidated X-Forwarded-Host headers.
- **Check:** Strip forwarding headers from external clients at your trusted edge load balancer.
- **Check:** Audit CDN cache keys and disable caching for error pages and personalized routes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
