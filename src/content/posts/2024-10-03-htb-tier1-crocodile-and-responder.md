---
title: "Hack The Box Tier 1 — Crocodile & Responder (Config Leaks & NTLM Defense)"
description: "HTB Starting Point Tier 1 analysis of Crocodile and Responder: leaked credential lists, PHP file inclusion controls, and mitigating LLMNR/NBT-NS & NTLM relay exposure."
pubDate: "2024-10-03"
slug: "htb-tier1-crocodile-and-responder"
category: "Web"
series: "hackthebox"
seriesOrder: 4
difficulty: "Beginner"
tags: ["hackthebox", "web", "lfi-rfi", "networking", "blue-team", "active-directory"]
officialUrl: "https://app.hackthebox.com/starting-point"
comments: true
readingTime: 5
---

Halloo **SuiiKawaii** dessu!! ✨ **Crocodile** and **Responder** highlight how leaked operational files and unvalidated remote file references impact real enterprise networks.

![Suisei Protections](/assets/images/protections/sui.gif)

## Key Security Insights
1. **Crocodile (Exposed Credentials + Hidden Login):** Anonymous FTP leaks `allowed.userlist` and `allowed.userlist.passwd`, while web path enumeration uncovers `/login.php`. Never store operational user exports on public file shares.
2. **Responder (Remote File Inclusion → NTLM Challenge):** When a Windows-hosted PHP app accepts unsanitized `?page=` values without disabling `allow_url_include`, UNC paths can trigger outbound SMB authentication attempts.
3. **Enterprise Hardening:**
   - Map `page` parameters through a **strict server-side allowlist** (`switch` / dictionary).
   - Disable `allow_url_include = Off` in `php.ini`.
   - Block outbound TCP `445` at egress firewalls and enforce **SMB signing + Kerberos** instead of NTLMv2.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
