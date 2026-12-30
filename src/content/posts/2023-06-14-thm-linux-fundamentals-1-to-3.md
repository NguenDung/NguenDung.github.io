---
title: "TryHackMe — Linux Fundamentals 1–3"
description: "Core Linux command-line notes from TryHackMe's Linux Fundamentals trilogy: navigation, file permissions, SSH, process inspection, cron jobs, and system logs."
pubDate: "2023-06-14"
slug: "thm-linux-fundamentals-1-to-3"
category: "Linux"
series: "tryhackme"
seriesOrder: 1
difficulty: "Beginner"
tags: ["tryhackme", "linux", "bash-cli", "permissions", "ssh", "cron"]
officialUrl: "https://tryhackme.com/room/linuxfundamentalspart1"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ TryHackMe's **Linux Fundamentals 1–3** trilogy is the ideal warmup alongside OverTheWire Bandit — covering file searching, permissions, `cron`, `systemd`, and log inspection.

![Suisei Linux](/assets/images/advice/linux.gif)

## Core Command Reference

```bash
# Search files by name or content quickly
find / -name "*.conf" 2>/dev/null
grep -rn "ACCESS_LOG" /var/log/ 2>/dev/null

# Inspect permissions, processes, and scheduled tasks
ls -la /home/
ps aux --sort=-%mem | head -n 15
cat /etc/crontab
```

## Key Takeaways
- **Permission bits (`rwx`)** control read (`4`), write (`2`), and execute (`1`) separately for owner, group, and others.
- **Automation & Logs:** Always inspect `/etc/crontab`, `/var/spool/cron/`, and `/var/log/apache2/` when auditing a host.
- **Transferring files safely:** Python's `python3 -m http.server 8000` paired with `curl` or `scp` makes lab file movement effortless.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
