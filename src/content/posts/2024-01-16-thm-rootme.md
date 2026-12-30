---
title: "TryHackMe — RootMe"
description: "Walkthrough notes for TryHackMe RootMe: web path discovery, why extension-blacklist upload checks fail, and auditing unexpected SUID binaries on Linux."
pubDate: "2024-01-16"
slug: "thm-rootme"
category: "Web"
series: "tryhackme"
seriesOrder: 7
difficulty: "Beginner"
tags: ["tryhackme", "web", "file-upload", "suid", "priv-esc", "nmap", "ssh"]
officialUrl: "https://tryhackme.com/room/rrootme"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **RootMe** pairs two timeless security lessons in one compact box: **file-upload allowlisting** and **SUID binary auditing**.

![Suisei Focus](/assets/images/picoctf/suisei-7.gif)

## Key Audit Stages
1. **Recon:** `nmap -sV` confirms SSH (`22`) and Apache HTTP (`80`). Directory enumeration uncovers `/panel/` (an upload form) and `/uploads/` (a publicly browsable upload folder).
2. **Upload Validation Lesson:** The form only rejects `.php` via a naive extension denylist instead of using a strict allowlist (`jpg`, `png`) and disabling script execution inside `/uploads/`.
3. **SUID Audit:** Searching for SUID binaries highlights a non-standard interpreter with the SUID bit set:
   ```bash
   find / -perm -4000 -type f 2>/dev/null
   ```
   Seeing `python` with SUID-root immediately flags a severe misconfiguration.

## Remediation Checklist
- Enforce strict upload allowlists, rename files to random UUIDs, and disable PHP/script handlers inside upload directories (`php_flag engine off`).
- Periodically audit SUID/SGID binaries against your distro baseline and remove unnecessary SUID bits (`chmod u-s`).

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
