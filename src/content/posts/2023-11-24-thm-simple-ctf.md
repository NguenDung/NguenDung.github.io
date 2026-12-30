---
title: "TryHackMe — Simple CTF"
description: "Analytical walkthrough of TryHackMe Simple CTF: port discovery, CMS version inventory, password hygiene lessons, and auditing sudo permissions safely."
pubDate: "2023-11-24"
slug: "thm-simple-ctf"
category: "Linux"
series: "tryhackme"
seriesOrder: 6
difficulty: "Beginner"
tags: ["tryhackme", "ctf", "recon", "priv-esc", "linux", "nmap", "cicd-security"]
officialUrl: "https://tryhackme.com/room/easyctf"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Simple CTF** is a classic first boot2root room that rewards methodical enumeration over noisy guesswork.

![Suisei Chill](/assets/images/picoctf/suisei-5.gif)

## Enumeration & Analysis Flow
1. **Port Inventory:** An `nmap -sV` scan reveals FTP (`21`), HTTP (`80`), and an SSH service running on a non-standard high port (`2222`).
2. **Web Discovery:** Directory enumeration exposes a `/simple/` path running an outdated CMS release — highlighting why tracking third-party CMS patch levels (SBOM / CVE inventory) is critical.
3. **Credential Hygiene:** Anonymous FTP leaves an internal note hinting at weak user credentials and password reuse across services.
4. **Privilege Review (`sudo -l`):** Once authenticated as the standard user, running `sudo -l` shows `NOPASSWD` permission on an interactive text editor (`vim`).

## Hardening Takeaways
- Keep CMS installations patched and remove unused `/simple` test installs.
- Never grant `sudo` access to interactive editors or pagers that allow shell escapes — use `sudoedit` with explicit file paths instead.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
