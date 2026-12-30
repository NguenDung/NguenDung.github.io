---
title: "TryHackMe — Kenobi (SMB, NFS & SUID PATH Auditing)"
description: "Detailed Linux infrastructure notes from TryHackMe Kenobi: enumerating SMB/NFS shares, ProFTPD patch hygiene, and why SUID binaries must use absolute command paths."
pubDate: "2024-06-11"
slug: "thm-kenobi"
category: "Linux"
series: "tryhackme"
seriesOrder: 10
difficulty: "Intermediate"
tags: ["tryhackme", "linux", "suid", "priv-esc", "networking", "nmap", "ssh"]
officialUrl: "https://tryhackme.com/room/kenobi"
comments: true
readingTime: 5
---

Halloo **SuiiKawaii** dessu!! ✨ **Kenobi** is one of the best intermediate Linux rooms on TryHackMe because every stage demonstrates a realistic enterprise misconfiguration.

![Suisei Privilege](/assets/images/privilege-escalation/sui.gif)

## Infrastructure Findings
1. **SMB & NFS Discovery:** `nmap` + `smbclient` reveal an anonymous share containing `log.txt` (documenting ProFTPD config and SSH key paths), while `showmount -e <IP>` exposes `/var` over NFS with overly broad export permissions.
2. **Outdated Service Risk:** ProFTPD `1.3.5` exposes `mod_copy` (`SITE CPFR` / `SITE CPTO`) without authentication — letting internal files be copied into the exported `/var/tmp` directory.
3. **SUID Relative `PATH` Bug:** Auditing SUID binaries uncovers `/usr/bin/menu`. Inspecting it with `strings /usr/bin/menu` reveals it invokes `curl`, `uname`, and `ifconfig` **without absolute paths** (`/usr/bin/curl`), making it vulnerable to `PATH` hijacking!

## Hardening Blueprint
- Restrict NFS exports to explicit IP ranges and enable `root_squash`.
- Always invoke binaries inside SUID/privileged programs using **full canonical paths** (`/usr/bin/...`) and sanitize `PATH`.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
