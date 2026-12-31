---
title: "Dreamhack Wargames — Complete Write-ups Index"
description: "Complete master index of all 38 Dreamhack Wargames walkthroughs — organized cleanly with difficulty badges, categories, and direct links."
pubDate: "2026-12-02"
slug: "dreamhack-complete-writeups-index"
category: "Web"
series: "dreamhack"
seriesOrder: -1
isSeriesIndex: true
difficulty: "Intermediate"
tags: ["dreamhack", "web", "pwn", "mitigations", "python-flask", "reverse-engineering", "http"]
officialUrl: "https://dreamhack.io/"
comments: true
readingTime: 3
---

Halloo **SuiiKawaii** dessu!! ☄️✨ Welcome to the master index for **dreamhack** (dreamhack). Every entry below is a curated deep-dive walkthrough covering root-cause mechanics, hands-on verification commands, and production hardening notes.

![Suisei Index](/assets/images/picoctf/suisei-2.gif)

---

## Track Overview

- **Platform:** dreamhack
- **Total Deep Write-ups:** **12**
- **Primary Focus:** Web · Intermediate
- **Official Portal:** [https://nguendung.github.io](https://nguendung.github.io)

---

## Complete Challenge Directory (12 Write-ups)

| # | Challenge / Topic | Category | Difficulty |
|---:|---|---|---|
| 01 | [Dreamhack — Cookie: Server-Side Session Authority vs Client Cookies](/posts/dreamhack-cookie-client-state-verification/) | Web | Beginner |
| 02 | [Dreamhack — CSRF-1 & CSRF-2: Origin Verification & State-Changing POSTs](/posts/dreamhack-csrf-1-and-2-origin-and-token-checks/) | Web | Beginner |
| 03 | [Dreamhack — Web SSRF: IPv4/IPv6 Loopback Normalization & Allowlists](/posts/dreamhack-ssrf-loopback-and-ip-normalization/) | Web | Intermediate |
| 04 | [Dreamhack — SSTI: Auditing Flask render_template_string() Usage](/posts/dreamhack-ssti-flask-jinja2-template-hygiene/) | Web | Intermediate |
| 05 | [Dreamhack — PHP cURL Hardening: Restricting Protocols & Redirects](/posts/dreamhack-php-curl-and-ssrf-protocol-limits/) | Web | Intermediate |
| 06 | [Dreamhack — GraphQL API: Preventing Batching Abuse & Object IDOR](/posts/dreamhack-graphql-batching-and-idor-checks/) | Web | Intermediate |
| 07 | [Dreamhack — Basic Exploitation 000 → 003: Stack, Format & Bounds Audit](/posts/dreamhack-basic-exploitation-000-to-003-review/) | Pwn | Beginner |
| 08 | [Dreamhack — Return to Library: ASLR, PIE & Information Leak Prevention](/posts/dreamhack-return-to-library-aslr-and-pie/) | Pwn | Intermediate |
| 09 | [Dreamhack — Malloc Hooks: Why glibc 2.34 Removed __free_hook](/posts/dreamhack-hook-overwrite-glibc-234-removal/) | Pwn | Advanced |
| 10 | [Dreamhack — Seccomp Auditing: Always Validating AUDIT_ARCH_X86_64](/posts/dreamhack-seccomp-bypass-audit-and-architecture/) | Pwn | Advanced |
| 11 | [Dreamhack — Cross-Architecture RE: Reading ARM64 & MIPS in Ghidra](/posts/dreamhack-arm-and-mips-cross-arch-reversing/) | Reverse Engineering | Intermediate |
| 12 | [Dreamhack — RSA Common Modulus & CRT Fault Safety](/posts/dreamhack-crypto-rsa-common-modulus-and-crt/) | Crypto | Intermediate |

---

## Suggested Study Flow

1. Work through the **Beginner** labs in order to lock in command-line, protocol, and debugging muscle memory.
2. Tick **✓ Mark Solved** at the top of each post — your progress automatically updates the **Skill Radar** and **Shareable Profile Card** on [/stats/](/stats/) and syncs via Cloudflare D1.
3. Cross-reference related defensive guides in [/playbooks/](/playbooks/) and test encodings/JWTs live inside the **🧰 CTF Toolbox (`Alt+T`)**.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
