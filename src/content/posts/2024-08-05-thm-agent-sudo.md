---
title: "TryHackMe — Agent Sudo (User-Agent Routing & Stego Triage)"
description: "Analytical walkthrough of TryHackMe Agent Sudo: HTTP User-Agent routing inspection, binwalk/steghide artifact extraction, and auditing outdated sudo version rules."
pubDate: "2024-08-05"
slug: "thm-agent-sudo"
category: "Forensics"
series: "tryhackme"
seriesOrder: 11
difficulty: "Intermediate"
tags: ["tryhackme", "http", "steganography", "forensics", "priv-esc", "burp-suite", "threat-hunting"]
officialUrl: "https://tryhackme.com/room/agentsudoctf"
comments: true
readingTime: 5
---

Halloo **SuiiKawaii** dessu!! ✨ **Agent Sudo** blends web header testing, image forensics, and classic Linux patch auditing into one tidy room.

![Suisei Focus](/assets/images/picoctf/suisei-3.gif)

## Stage-by-Stage Triage
1. **Custom `User-Agent` Routing:** The web homepage hints at codenames via `User-Agent`. Sending single-letter `User-Agent` headers via `curl -sA "R"` or Burp Intruder reveals a redirect to an internal agent memo.
2. **Forensic Extraction:** Downloaded image artifacts contain embedded ZIP data discovered immediately via `binwalk`:
   ```bash
   binwalk -e cutie.png
   exiftool cute-alien.jpg
   ```
3. **Sudo Version Review:** Checking `sudo --version` and `sudo -l` highlights an older sudo release affected by **CVE-2019-14287** (the `(ALL, !root)` UID `-1` bypass) — a great reminder why patching core privilege utilities is non-negotiable.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
