---
title: "TryHackMe — Pickle Rick"
description: "Step-by-step web reconnaissance notes for TryHackMe Pickle Rick: HTML comments, robots.txt discovery, command-filter design flaws, and least-privilege web users."
pubDate: "2024-04-21"
slug: "thm-pickle-rick"
category: "Web"
series: "tryhackme"
seriesOrder: 9
difficulty: "Beginner"
tags: ["tryhackme", "web", "recon", "command-injection", "linux"]
officialUrl: "https://tryhackme.com/room/picklerick"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Pickle Rick** is a lighthearted web CTF that shows how small info leaks in HTML comments and `robots.txt` chain together quickly.

![Suisei Cheer](/assets/images/picoctf/suisei-9.gif)

## Audit Findings
1. **Inspecting Page Source:** Viewing the HTML source of `/` immediately reveals a leftover developer comment disclosing a valid username (`R1ckRul3s`).
2. **Checking `robots.txt` & Common Paths:** `/robots.txt` leaks a passphrase string, while `/login.php` accepts those credentials and opens a diagnostic command panel.
3. **Why Denylists Fail:** The panel blocks a tiny list of commands (`cat`, `more`, `less`), yet leaves dozens of standard POSIX readers (`nl`, `head`, `tail`, `awk`, `strings`) and unrestricted `sudo` rights for `www-data`.

## Security Lessons
- Strip developer comments and hardcoded credentials from templates before deployment.
- Never run web services (`www-data`) with `NOPASSWD: ALL` in `/etc/sudoers`!

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
