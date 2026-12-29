---
title: "TryHackMe — Bounty Hacker"
description: "Notes from TryHackMe Bounty Hacker: checking anonymous FTP files, SSH password policy auditing, and understanding sudo tar checkpoint risks."
pubDate: "2024-03-08"
slug: "thm-bounty-hacker"
category: "Linux"
series: "tryhackme"
seriesOrder: 8
difficulty: "Beginner"
tags: ["tryhackme", "ctf", "ssh", "priv-esc", "linux"]
officialUrl: "https://tryhackme.com/room/cowboyhacker"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Bounty Hacker** is a fun Cowboy Bebop–themed beginner room that reinforces three foundational hygiene checks: FTP access control, SSH auth hardening, and least-privilege `sudoers`.

![Suisei Sparkle](/assets/images/picoctf/suisei-8.gif)

## Walkthrough Summary
1. **Service Scan:** Ports `21` (FTP), `22` (SSH), and `80` (HTTP) are open.
2. **FTP Audit:** Anonymous FTP exposes `task.txt` (revealing an author username) and `locks.txt` (an internal wordlist left behind on a public share).
3. **Auth Hardening Lesson:** Because SSH permits weak password login instead of enforcing key-only authentication + rate limiting (`fail2ban`), the leaked account is immediately exposed.
4. **Sudoers Audit:** Running `sudo -l` reveals unrestricted `sudo /bin/tar` access. Utilities like `tar` support arbitrary action flags (`--checkpoint-action`), making them unsafe to grant as root without exact fixed arguments.

## Fixes
- Disable anonymous FTP and enforce SSH key-only logins (`PasswordAuthentication no`).
- Wrap privileged archive tasks in a root-owned script with fixed paths rather than granting raw `sudo /bin/tar`.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
