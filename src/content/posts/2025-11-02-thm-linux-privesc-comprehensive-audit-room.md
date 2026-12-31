---
title: "TryHackMe — Linux PrivEsc: Auditing Sudo, SUID, Cron, NFS & Capabilities"
description: "Structured defensive audit covering every classic Linux privilege escalation vector tested in the TryHackMe Linux PrivEsc room."
pubDate: "2025-11-02"
slug: "thm-linux-privesc-comprehensive-audit-room"
category: "Linux"
series: "tryhackme"
seriesOrder: 24
difficulty: "Intermediate"
tags: ["tryhackme","linux","priv-esc","suid","cron"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **TryHackMe — Linux PrivEsc: Auditing Sudo, SUID, Cron, NFS & Capabilities**, focusing on **Systematic host auditing across sudoers, SUID/SGID, cron jobs, NFS `no_root_squash`, and capabilities** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Overview & Security Context

Structured defensive audit covering every classic Linux privilege escalation vector tested in the TryHackMe Linux PrivEsc room.

### Root Cause & Core Principle
Small administration shortcuts—like NFS `no_root_squash`, wildcard tar cron jobs, or `LD_PRELOAD` in `env_keep`—compound into full root takeover.

| Field | Detail |
|---|---|
| **Core Focus** | Systematic host auditing across sudoers, SUID/SGID, cron jobs, NFS `no_root_squash`, and capabilities |
| **Difficulty** | Intermediate |
| **Category** | Linux |
| **Tags** | `#tryhackme` · `#linux` · `#priv-esc` · `#suid` · `#cron` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Baseline Linux privilege-escalation audit snippet
cat /etc/exports 2>/dev/null | grep -v '^#'
find / -perm -4000 -type f 2>/dev/null
getcap -r / 2>/dev/null
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Enforce `root_squash` on every NFS export and avoid `env_keep+=LD_PRELOAD` in `/etc/sudoers`.
- **Action:** Avoid unquoted wildcards (`*`) in privileged `tar`/`rsync` cron jobs by passing `--` and explicit paths.
- **Action:** Run automated Lynis/CIS hardening baselines after initial server provisioning.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
