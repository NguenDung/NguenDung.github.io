---
title: "TryHackMe — Linux Privilege Auditing: SUID, Capabilities & Sudoers Hygiene"
description: "Systematic defensive checklist for auditing Linux SUID binaries, POSIX file capabilities, writable cron scripts, and tight sudoers rules."
pubDate: "2024-03-04"
slug: "thm-linux-hardening-and-least-privilege"
category: "Linux"
series: "tryhackme"
seriesOrder: 16
difficulty: "Beginner"
tags: ["tryhackme", "linux", "priv-esc", "suid", "permissions", "cron"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **TryHackMe — Linux Privilege Auditing: SUID, Capabilities & Sudoers Hygiene**, breaking down **Linux SUID bits, file capabilities (getcap), and strict sudoers scoping** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## 1. Overview & Technical Context

Systematic defensive checklist for auditing Linux SUID binaries, POSIX file capabilities, writable cron scripts, and tight sudoers rules.

### Root Cause & Security Principle
Wildcard sudoers entries, unnecessary SUID bits on interpreters, and group-writable root cron scripts turn minor accounts into full root.

| Field | Detail |
|---|---|
| **Core Focus** | Linux SUID bits, file capabilities (getcap), and strict sudoers scoping |
| **Difficulty** | Beginner |
| **Tags** | `#tryhackme` · `#linux` · `#priv-esc` · `#suid` · `#permissions` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```bash
# Defensive Linux host privilege baseline audit
find / -perm -4000 -type f 2>/dev/null
getcap -r / 2>/dev/null
sudo -l 2>/dev/null
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Avoid granting NOPASSWD sudo to editors, pagers, or scripting interpreters.
- **Action:** Strip unused SUID bits and monitor /usr/bin capabilities via integrity tools.
- **Action:** Ensure all root cron jobs and PATH directories are owned strictly by root with 0755/0644 permissions.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
