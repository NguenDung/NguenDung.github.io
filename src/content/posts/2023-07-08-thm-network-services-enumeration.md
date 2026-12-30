---
title: "TryHackMe — Network Services Enumeration (SMB, Telnet & FTP)"
description: "Hands-on service discovery and security hygiene notes for SMB shares, legacy Telnet banners, and anonymous FTP configurations on TryHackMe."
pubDate: "2023-07-08"
slug: "thm-network-services-enumeration"
category: "Linux"
series: "tryhackme"
seriesOrder: 2
difficulty: "Beginner"
tags: ["tryhackme", "networking", "recon", "linux", "nmap", "ssh"]
officialUrl: "https://tryhackme.com/room/networkservices"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Network Services** teaches how to enumerate exposed ports cleanly with `nmap`, inspect unauthenticated SMB/FTP shares, and recognize why legacy plaintext services should be replaced.

![Suisei Focus](/assets/images/picoctf/suisei-2.gif)

## Enumeration Commands

```bash
# Service & version scan on lab target
nmap -sV -sC -p 21,23,139,445 <TARGET_IP>

# List publicly readable SMB shares safely
smbclient -L //<TARGET_IP>/ -N

# Check whether anonymous FTP login is enabled
ftp <TARGET_IP>   # user: anonymous
```

## Hardening Notes
- Disable **anonymous SMB/FTP** access and require **SFTP/SSH** instead of cleartext FTP or Telnet.
- Enforce **SMBv3 signing & encryption** to prevent eavesdropping and relay attacks on internal LANs.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
