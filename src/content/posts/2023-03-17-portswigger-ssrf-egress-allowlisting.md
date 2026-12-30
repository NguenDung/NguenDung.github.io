---
title: "PortSwigger Academy — SSRF Architecture & Egress Allow-Listing"
description: "Analyzing server-side URL fetchers, cloud metadata endpoints, DNS rebinding pitfalls, and network-level egress filtering to prevent SSRF."
pubDate: "2023-03-17"
slug: "portswigger-ssrf-egress-allowlisting"
category: "Web"
series: "portswigger"
seriesOrder: 4
difficulty: "Intermediate"
tags: ["portswigger", "web", "ssrf", "networking", "cloud-security", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — SSRF Architecture & Egress Allow-Listing**, focusing on **Server-side outbound HTTP clients and internal network trust boundaries** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Core Concept & Architecture

Analyzing server-side URL fetchers, cloud metadata endpoints, DNS rebinding pitfalls, and network-level egress filtering to prevent SSRF.

### Why This Matters in Practice
Accepting arbitrary user-supplied URLs for webhooks or previews without resolving DNS and blocking private/link-local IP ranges exposes internal services and metadata endpoints.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Server-side outbound HTTP clients and internal network trust boundaries |
| **Difficulty** | Intermediate |
| **Key Tags** | `#portswigger` · `#web` · `#ssrf` · `#networking` · `#cloud-security` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```python
import ipaddress, socket
from urllib.parse import urlparse

def is_safe_public_url(raw_url: str, allowed_hosts: set[str]) -> bool:
    u = urlparse(raw_url)
    if u.scheme != "https" or u.hostname not in allowed_hosts:
        return False
    for _, _, _, _, sockaddr in socket.getaddrinfo(u.hostname, 443):
        ip = ipaddress.ip_address(sockaddr[0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
            return False
    return True
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Enforce strict hostname allow-lists instead of fragile string denylists.
- **Check:** Disable automatic HTTP redirects in server-side fetchers or re-validate every hop.
- **Check:** Require IMDSv2 hop limits and egress firewall rules in cloud environments.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
