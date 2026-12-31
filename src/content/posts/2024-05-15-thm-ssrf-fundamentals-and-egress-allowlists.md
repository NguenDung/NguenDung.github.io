---
title: "TryHackMe — SSRF Fundamentals: Blocking Internal & Metadata Pivots"
description: "Validating DNS resolution results against RFC 1918/link-local CIDRs and preventing DNS rebinding or redirect bypasses on server-side fetchers."
pubDate: "2024-05-15"
slug: "thm-ssrf-fundamentals-and-egress-allowlists"
category: "Web"
series: "tryhackme"
seriesOrder: 36
difficulty: "Intermediate"
tags: ["tryhackme","web","ssrf","networking","cloud-security"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **TryHackMe — SSRF Fundamentals: Blocking Internal & Metadata Pivots**, focusing on **Post-DNS IP validation, redirect disabling, and IMDSv2 protection against SSRF** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## 1. Overview & Security Context

Validating DNS resolution results against RFC 1918/link-local CIDRs and preventing DNS rebinding or redirect bypasses on server-side fetchers.

### Root Cause & Core Principle
Checking only string prefixes (`http://127.0.0.1`) is bypassed by alternate IP notations, IPv6-mapped addresses, HTTP redirects, and DNS rebinding.

| Field | Detail |
|---|---|
| **Core Focus** | Post-DNS IP validation, redirect disabling, and IMDSv2 protection against SSRF |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#tryhackme` · `#web` · `#ssrf` · `#networking` · `#cloud-security` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Resolve host first, reject all private/loopback/link-local IPs, and disable redirects
import ipaddress, socket
for family, _, _, _, sockaddr in socket.getaddrinfo(hostname, port, proto=socket.IPPROTO_TCP):
    ip = ipaddress.ip_address(sockaddr[0])
    if not ip.is_global:
        raise ValueError(f"Blocked non-global SSRF target: {ip}")
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Validate the resolved IP address right before connecting (checking `ip.is_global`) and disable automatic HTTP redirects.
- **Action:** Route outbound webhook/preview fetchers through a dedicated egress proxy with explicit domain allowlists.
- **Action:** Require IMDSv2 on cloud instances so simple GET SSRF cannot read IAM metadata credentials.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
