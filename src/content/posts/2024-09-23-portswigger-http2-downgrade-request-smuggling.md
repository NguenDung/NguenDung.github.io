---
title: "PortSwigger — HTTP/2 Downgrade Smuggling (`H2.CL` / `H2.TE`) Defense"
description: "How frontend HTTP/2-to-HTTP/1.1 translation introduces desync vulnerabilities and why end-to-end HTTP/2 + strict header validation fixes it."
pubDate: "2024-09-23"
slug: "portswigger-http2-downgrade-request-smuggling"
category: "Web"
series: "portswigger"
seriesOrder: 29
difficulty: "Advanced"
tags: ["portswigger","web","request-smuggling","http","cache-poisoning"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **PortSwigger — HTTP/2 Downgrade Smuggling (`H2.CL` / `H2.TE`) Defense**, focusing on **End-to-end HTTP/2 upstream transport and rejecting CRLF or conflicting length headers** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## 1. Overview & Security Context

How frontend HTTP/2-to-HTTP/1.1 translation introduces desync vulnerabilities and why end-to-end HTTP/2 + strict header validation fixes it.

### Root Cause & Core Principle
Downgrading HTTP/2 requests to HTTP/1.1 on backend connections allows mismatched `content-length`, `transfer-encoding`, or injected CRLF headers to split request boundaries.

| Field | Detail |
|---|---|
| **Core Focus** | End-to-end HTTP/2 upstream transport and rejecting CRLF or conflicting length headers |
| **Difficulty** | Advanced |
| **Category** | Web |
| **Tags** | `#portswigger` · `#web` · `#request-smuggling` · `#http` · `#cache-poisoning` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```nginx
# Keep HTTP/2 end-to-end where supported and reject malformed/ambiguous HTTP headers
proxy_http_version 1.1;
ignore_invalid_headers on;
underscores_in_headers off;
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Use HTTP/2 end-to-end between reverse proxies and backends whenever supported.
- **Action:** Reject HTTP/2 requests containing `Transfer-Encoding`, CRLF in header names/values, or mismatched `Content-Length`.
- **Action:** Avoid reusing pooled HTTP/1.1 backend connections after any framing parse error.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
