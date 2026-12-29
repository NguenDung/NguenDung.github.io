---
title: "HTB Retired — Bashed (Exposed Dev Shells & Cron Hardening)"
description: "Analytical notes from HTB Bashed: why leftover development tools in webroots are dangerous, auditing sudoers service users, and locking down world-writable cron folders."
pubDate: "2025-07-22"
slug: "htb-retired-bashed"
category: "Linux"
series: "hackthebox"
seriesOrder: 9
difficulty: "Intermediate"
tags: ["hackthebox", "web", "linux", "cron", "priv-esc"]
officialUrl: "https://app.hackthebox.com/machines/Bashed"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Bashed** tells a super realistic developer story: someone built a web diagnostic shell (`phpbash`) for local testing and forgot to remove `/dev/` before shipping!

![Suisei Linux](/assets/images/advice/linux.gif)

## Root-Cause Chain
1. **Leftover `/dev/` Directory:** Directory enumeration spots `/dev/phpbash.php` publicly reachable on port `80` with zero authentication.
2. **Over-Permissive `sudoers`:** Checking `sudo -l` reveals `www-data` can run commands as `scriptmanager` without a password.
3. **Writable Root Cron Directory:** Inspecting `/scripts/` reveals a Python script executed periodically by `root`'s crontab, yet owned/writable by the non-root `scriptmanager` account!

## Hardening Rules
- Never deploy `/dev/`, `/test/`, or debug endpoints to internet-facing servers.
- Every script invoked by `root` cron **and its parent directory** must be owned by `root:root` with mode `0755` / `0644` (never group- or other-writable!).

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
