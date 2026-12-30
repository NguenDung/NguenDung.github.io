---
title: "CTF Field Lab — Blue Team Log Triage with grep, awk, sort & jq"
description: "Defensive log analysis field guide: slicing Apache/Nginx access logs and JSON cloud logs with grep, awk, uniq -c, and jq to spot anomalies rapidly."
pubDate: "2026-05-21"
slug: "ctf-lab-blue-team-log-analysis-awk-jq"
category: "Linux"
series: "ctf-labs"
seriesOrder: 12
difficulty: "Beginner"
tags: ["ctf-labs", "linux", "bash-cli", "forensics", "automation", "threat-hunting"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 4
---

# CTF Field Lab — Blue Team Log Triage with grep, awk, sort & jq

Halloo **SuiiKawaii** dessu!! Blue Team & SOC CTFs love throwing 100,000-line `access.log` or JSONL files at you. Four UNIX filters turn that chaos into instant answers!

![Suisei](/assets/images/picoctf/suisei-4.gif)

## Task

Identify top client IPs, HTTP 404/500 spikes, suspicious User-Agents, and JSON fields in seconds.

---

## A little bit of Theory

- Chaining `awk` → `sort` → `uniq -c` → `sort -rn` builds instant frequency histograms on any structured log.
- `jq` slices, filters, and aggregates JSON / JSONL audit trails cleanly without brittle regexes.

---

## Solution

```bash
# 1. Top 10 most active client IPs in Apache/Nginx access.log
awk '{print $1}' access.log | sort | uniq -c | sort -rn | head -n 10

# 2. List all HTTP 200 paths requested by a specific suspicious IP
awk '$1 == "10.0.0.42" && $9 == 200 {print $7}' access.log | sort -u

# 3. Query JSONL audit logs with jq (group failed logins by user)
jq -r 'select(.event == "login_failed") | .username' audit.jsonl | sort | uniq -c | sort -rn
```

---

## Troubleshooting & Defense

- Always add `LC_ALL=C` before `sort` or `grep` on multi-gigabyte log files — it speeds up ASCII comparisons by 3–5×!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
