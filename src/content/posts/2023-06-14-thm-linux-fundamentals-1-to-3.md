---
title: "TryHackMe — Linux Fundamentals 1–3"
description: "Core Linux command-line notes from TryHackMe's Linux Fundamentals trilogy: navigation, file permissions, SSH, process inspection, cron jobs, and system logs."
pubDate: "2023-07-10"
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

Halloo **SuiiKawaii** dessu!! ✨ TryHackMe's **Linux Fundamentals 1–3** trilogy builds the exact command-line reflexes you rely on in every lab, defensive audit, and CTF box afterward. Instead of memorizing fifty obscure flags, these three rooms focus on moving confidently through the filesystem, reading permissions accurately, checking running automation, and inspecting logs.

![Suisei Linux](/assets/images/advice/linux.gif)

---

## Navigating the Filesystem & Stream Operators

In Part 1, everything revolves around locating files quickly and chaining commands with shell operators (`|`, `>`, `>>`, `&`, `&&`). When searching an unfamiliar host, pairing `find` with stderr redirection (`2>/dev/null`) suppresses noisy `Permission denied` lines so real hits stand out:

```bash
# Find configuration or flag files across the filesystem quietly
find /etc /var /home -type f -name "*.conf" 2>/dev/null | head -n 10

# Search recursively for keywords inside log directories
grep -rn "Accepted password" /var/log/ 2>/dev/null
```

Keep the difference between `>` and `>>` crystal clear: `>` overwrites the destination file from byte zero, while `>>` appends cleanly to the end.

---

## Decoding Users, Groups, and Permission Octals

Part 2 introduces user switching (`su`, `sudo`), SSH login (`ssh user@target`), and Linux's 9-bit discretionary permission model (`rwxrwxrwx`). Every file and directory grants read (`4`), write (`2`), and execute (`1`) rights separately for **User (owner)**, **Group**, and **Others**:

| Symbolic | Octal | Meaning on a Regular File | Meaning on a Directory |
|---|---|---|---|
| `rwx` | `7` | Read, modify, and execute as a program | List contents, create/delete files, `cd` into it |
| `r-x` | `5` | Read and execute, no modifications | List contents and `cd` into it |
| `rw-` | `6` | Read and write (ideal for configs/notes) | List/create entries, cannot traverse (`cd`) |
| `r--` | `4` | Read-only | Read filenames, cannot open metadata or `cd` |

Checking ownership and permissions before editing or running scripts saves endless confusion, especially when troubleshooting SSH keys or shared service directories:

```bash
ls -la /home/tryhackme/
id
chmod 600 ~/.ssh/id_ed25519
```

Look carefully at the mode string in the first column (`-rw-------` vs `-rwxr-xr-x`) along with the owner and group columns—OpenSSH refuses to load any private key that is readable by group or world users, and executable scripts require the `x` bit for whichever identity runs them.

---

## Processes, Systemd Services, and Scheduled Cron Jobs

Part 3 moves into host operations: inspecting live processes (`ps aux`), terminating hung jobs (`kill <PID>`), checking background daemons (`systemctl status <service>`), and reading scheduled **cron** tasks. Misconfigured or unexpected entries in `/etc/crontab` or user crontabs (`crontab -l`) are among the first things defenders check when auditing a Linux machine:

```bash
ps aux --sort=-%mem | head -n 6
systemctl is-active ssh apache2
cat /etc/crontab
```

```text
# m h dom mon dow user  command
17 *  * * *   root    cd / && run-parts --report /etc/cron.hourly
0  2  * * *   backup  /usr/local/bin/rotate_logs.sh
```

Reading the five timing fields (`minute hour day-of-month month day-of-week`) tells you immediately when a script fires and **which user account** runs it. If a root-owned cron job points to a script writable by a lower-privileged user, that becomes an immediate privilege escalation risk on multi-user systems.

---

## Inspecting Logs & Moving Lab Artifacts Safely

Finally, Part 3 covers HTTP/system logs under `/var/log/` and simple lab file transfers. Hosting a temporary read-only directory over HTTP with Python—or copying over SSH with `scp`—lets you pull tools or logs without leaving clutter behind:

```bash
# Inspect recent web requests and authentication events
tail -n 15 /var/log/apache2/access.log
grep -E "404|500" /var/log/apache2/access.log | tail -n 10

# Transfer a report cleanly over SSH, or serve a lab folder briefly
scp user@10.10.10.50:/var/log/apache2/access.log ./lab_access.log
python3 -m http.server 8000 --bind 127.0.0.1
```

Notice `--bind 127.0.0.1` when testing locally—only bind to a VPN interface when intentionally pulling files into an isolated lab VM, and shut the server down (`Ctrl+C`) immediately afterward.

---

## Beginner Auditing Habits to Carry Forward

- Always run `id` and `pwd` first when landing on a new host so you know your exact identity and working directory.
- Inspect permissions with `ls -la` before assuming why a script failed or why SSH rejected a key.
- Review `/etc/crontab`, `/etc/cron.d/`, and active `systemctl` units whenever mapping what runs automatically on a system.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
