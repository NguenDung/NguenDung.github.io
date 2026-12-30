---
title: "PortSwigger Academy — HTTP Request Smuggling & End-to-End HTTP/2 Framing"
description: "Understanding Content-Length vs Transfer-Encoding parser disagreements between proxies and backends, and how strict RFC 9112 normalization prevents desync."
pubDate: "2023-12-27"
slug: "portswigger-http-request-smuggling-framing-hygiene"
category: "Web"
series: "portswigger"
seriesOrder: 17
difficulty: "Advanced"
tags: ["portswigger", "web", "request-smuggling", "http", "networking", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — HTTP Request Smuggling & End-to-End HTTP/2 Framing**, focusing on **Proxy-to-origin HTTP/1.1 framing ambiguity and HTTP/2 downgrade risks** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## 1. Core Concept & Architecture

Understanding Content-Length vs Transfer-Encoding parser disagreements between proxies and backends, and how strict RFC 9112 normalization prevents desync.

### Why This Matters in Practice
When a front-end CDN and back-end server disagree on message body length boundaries, leftover bytes can prefix the next pipelined user request.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Proxy-to-origin HTTP/1.1 framing ambiguity and HTTP/2 downgrade risks |
| **Difficulty** | Advanced |
| **Key Tags** | `#portswigger` · `#web` · `#request-smuggling` · `#http` · `#networking` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```text
# Hardening checklist at edge proxy & origin
1. Speak HTTP/2 end-to-end where supported; avoid HTTP/2 -> HTTP/1.1 downgrade quirks.
2. Reject requests containing BOTH Transfer-Encoding and Content-Length (HTTP 400).
3. Normalize headers strictly and never reuse ambiguous backend connections.
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Keep reverse proxies and application servers updated with strict RFC 9112 header parsing.
- **Check:** Reject malformed Transfer-Encoding obfuscations and duplicate Content-Length headers.
- **Check:** Prefer end-to-end HTTP/2 without connection sharing across untrusted tenants.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/markdown/suii.gif)
