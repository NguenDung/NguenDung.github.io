---
title: "picoCTF — Who are you?: HTTP Request Headers & Content Negotiation"
description: "Exploring User-Agent, Referer, Date, DNT, X-Forwarded-For, and Accept-Language headers in curl to understand HTTP metadata trust boundaries."
pubDate: "2023-01-25"
slug: "picoctf-2021-who-are-you-headers"
category: "Web"
series: "picoctf"
seriesOrder: 76
difficulty: "Beginner"
tags: ["picoctf", "web", "http", "recon", "ctf"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **picoCTF — Who are you?: HTTP Request Headers & Content Negotiation**, breaking down **Client-controlled HTTP request headers and server-side header validation** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Overview & Technical Context

Exploring User-Agent, Referer, Date, DNT, X-Forwarded-For, and Accept-Language headers in curl to understand HTTP metadata trust boundaries.

### Root Cause & Security Principle
HTTP request headers are plain text chosen by the client and must never be trusted as cryptographic proof of identity, browser, or client IP.

| Field | Detail |
|---|---|
| **Core Focus** | Client-controlled HTTP request headers and server-side header validation |
| **Difficulty** | Beginner |
| **Tags** | `#picoctf` · `#web` · `#http` · `#recon` · `#ctf` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```bash
# Craft custom HTTP request headers cleanly with curl
curl -s http://target.example/   -H "User-Agent: PicoBrowser"   -H "Referer: http://target.example/"   -H "Date: Wed, 21 Oct 2018 07:28:00 GMT"   -H "DNT: 1"   -H "Accept-Language: sv"
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Treat User-Agent, Referer, and Accept-Language strictly as untrusted hints.
- **Action:** Only read X-Forwarded-For from your own trusted reverse proxy hops.
- **Action:** Keep access control tied to signed server sessions rather than HTTP headers.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
