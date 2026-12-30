---
title: "Hack The Box Tier 2 — Archetype & Oopsie (Service & IDOR Auditing)"
description: "HTB Starting Point Tier 2 walkthrough notes for Archetype and Oopsie: auditing backup configs, least-privilege MSSQL accounts, IDOR cookie checks, and relative PATH hygiene."
pubDate: "2024-12-07"
slug: "htb-tier2-archetype-and-oopsie"
category: "Web"
series: "hackthebox"
seriesOrder: 5
difficulty: "Intermediate"
tags: ["hackthebox", "web", "cookies-sessions", "auth-bypass", "priv-esc", "idor"]
officialUrl: "https://app.hackthebox.com/starting-point"
comments: true
readingTime: 5
---

Halloo **SuiiKawaii** dessu!! ✨ **Archetype** and **Oopsie** step up to multi-stage chains combining backup-file hygiene, database least privilege, and web authorization checks.

![Suisei Sparkle](/assets/images/picoctf/suisei-6.gif)

## Chained Lessons
- **Archetype:** A plaintext `prod.dtsConfig` file sitting on an open SMB share exposes an MSSQL service credential with overly elevated `sysadmin` privileges. **Fix:** Store secrets in a vault/managed identity and disable `xp_cmdshell` on SQL Server.
- **Oopsie:** Sequential `?id=` parameters on `/cdn-cgi/login/admin.php` expose another user's access ID (classic **IDOR**), while client-editable role cookies trust user-supplied values without cryptographic signing. **Fix:** Sign sessions server-side and enforce authorization checks on every object lookup.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
