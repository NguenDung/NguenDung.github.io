---
title: "Hack The Box Tier 0 — Meow & Fawn (Telnet & FTP Hygiene)"
description: "Starting Point Tier 0 notes for HTB Meow and Fawn: VPN checks, nmap service discovery, unauthenticated Telnet, and anonymous FTP misconfigurations."
pubDate: "2024-05-12"
slug: "htb-tier0-meow-and-fawn"
category: "Linux"
series: "hackthebox"
seriesOrder: 1
difficulty: "Beginner"
tags: ["hackthebox", "networking", "recon", "linux", "nmap", "ssh"]
officialUrl: "https://app.hackthebox.com/starting-point"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Meow** and **Fawn** are the first two boxes in HTB Starting Point — verifying your OpenVPN tunnel (`tun0`) and teaching why legacy unauthenticated services are instant red flags.

![Suisei Linux](/assets/images/advice/linux.gif)

## Lab Reconnaissance

```bash
# Confirm HTB VPN connectivity & inspect open ports
ping -c 2 <TARGET_IP>
nmap -sV -p- --min-rate 2000 <TARGET_IP>
```

- **Meow (`23/tcp` Telnet):** Allows blank-password `root` login over plaintext Telnet — demonstrating why Telnet should always be replaced by key-authenticated SSH (`PermitRootLogin no`).
- **Fawn (`21/tcp` vsftpd):** Permits `anonymous` login and exposes files directly in the FTP root — reminding admins to disable `anonymous_enable=YES` and move to SFTP.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
