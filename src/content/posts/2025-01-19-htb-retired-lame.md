---
title: "HTB Retired — Lame (Legacy Samba CVE & Patching Review)"
description: "Post-mortem study notes on HTB's very first retired machine, Lame: service fingerprinting with nmap, spotting rabbit holes (vsftpd 2.3.4), and patching Samba 3.0.20."
pubDate: "2025-01-19"
slug: "htb-retired-lame"
category: "Linux"
series: "hackthebox"
seriesOrder: 6
difficulty: "Intermediate"
tags: ["hackthebox", "linux", "networking", "recon", "blue-team", "nmap", "command-injection"]
officialUrl: "https://app.hackthebox.com/machines/Lame"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Lame** is Machine `#1` in Hack The Box history — famous for teaching two timeless habits: **verify every port thoroughly** and **don't fall into the first banner rabbit hole**.

![Suisei Focus](/assets/images/picoctf/suisei-5.gif)

## Enumeration & Root-Cause Review
1. **Full Service Inventory:** `nmap -sV -sC` reveals `vsftpd 2.3.4` (`21`), OpenSSH (`22`), and `Samba 3.0.20-Debian` (`139`/`445`).
2. **Spotting the Rabbit Hole:** While `vsftpd 2.3.4` is historically associated with a famous backdoor, on Lame the service is patched/firewalled — forcing you to inspect the remaining services rather than assuming.
3. **Root Cause (CVE-2007-2447):** Samba `3.0.20` passed unsanitized username strings into `/bin/sh` when `username map script` was configured — a textbook OS command-injection flaw in a core daemon.

## Takeaway
Maintain automated asset & CVE inventories across internal services, disable unneeded legacy SMB daemons, and upgrade past unsupported OS releases.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
