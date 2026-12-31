---
title: "CyberDefenders — Linux Incident Triage: `auditd`, SSH Keys & Systemd Persistence"
description: "Checking common Linux persistence locations (`authorized_keys`, systemd timers, `/etc/ld.so.preload`, cron) and querying `ausearch` cleanly."
pubDate: "2023-06-10"
slug: "blueteam-linux-auditd-and-persistence-triage"
category: "Forensics"
series: "blueteam"
seriesOrder: 18
difficulty: "Intermediate"
tags: ["cyberdefenders","blue-team","linux","sysmon","forensics"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **CyberDefenders — Linux Incident Triage: `auditd`, SSH Keys & Systemd Persistence**, focusing on **Linux host DFIR checklist and high-signal `auditd` rule sets** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## 1. Overview & Security Context

Checking common Linux persistence locations (`authorized_keys`, systemd timers, `/etc/ld.so.preload`, cron) and querying `ausearch` cleanly.

### Root Cause & Core Principle
Attackers maintain quiet Linux access via unauthorized SSH keys, hidden systemd services, or `LD_PRELOAD` hooks that survive simple process kills.

| Field | Detail |
|---|---|
| **Core Focus** | Linux host DFIR checklist and high-signal `auditd` rule sets |
| **Difficulty** | Intermediate |
| **Category** | Forensics |
| **Tags** | `#cyberdefenders` · `#blue-team` · `#linux` · `#sysmon` · `#forensics` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Quick read-only Linux persistence sweep across SSH, cron, systemd, and ld.so.preload
ls -la /etc/ld.so.preload /etc/cron.d/ /etc/systemd/system/ 2>/dev/null
find /home /root -name authorized_keys -exec ls -la {} + 2>/dev/null
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Configure `auditd` rules watching `/etc/passwd`, `/etc/sudoers`, `/etc/ssh/`, and `execve` syscalls.
- **Action:** Ship Linux syslog and `auditd` events off-host immediately so root compromises cannot scrub trails.
- **Action:** Compare installed package binaries against package manager digests (`dpkg -V` / `rpm -Va`).

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
