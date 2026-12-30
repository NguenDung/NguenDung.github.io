---
title: "Hack The Box Tier 0 — Dancing & Redeemer (SMB & Redis Auth)"
description: "HTB Starting Point Tier 0 notes for Dancing and Redeemer: auditing unauthenticated SMB shares and exposed Redis port 6379 instances."
pubDate: "2024-06-28"
slug: "htb-tier0-dancing-and-redeemer"
category: "Linux"
series: "hackthebox"
seriesOrder: 2
difficulty: "Beginner"
tags: ["hackthebox", "networking", "recon", "blue-team", "linux"]
officialUrl: "https://app.hackthebox.com/starting-point"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Dancing** and **Redeemer** spotlight two of the most common misconfigurations found in real cloud and internal pentests: **open SMB shares** and **passwordless Redis**.

![Suisei Focus](/assets/images/picoctf/suisei-4.gif)

## Audit Commands

```bash
# Dancing: enumerate SMB shares without credentials
smbclient -L //<TARGET_IP>/ -N

# Redeemer: inspect an exposed Redis instance
redis-cli -h <TARGET_IP> INFO keyspace
```

## Hardening Blueprint
- **SMB:** Remove guest/anonymous share read permissions and audit ACLs on `WorkShares` / `Public` shares.
- **Redis:** Always bind `bind 127.0.0.1 ::1`, enable `protected-mode yes`, require strong `requirepass` / ACL users, and block port `6379` at the firewall.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
