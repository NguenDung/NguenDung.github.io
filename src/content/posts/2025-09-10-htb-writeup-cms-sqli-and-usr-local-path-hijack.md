---
title: "Hack The Box — Writeup: Group-Writable `/usr/local/bin` PATH Hijacking"
description: "Examining how `staff` group write access on `/usr/local/bin` combined with root SSH PAM login hooks leads to privilege escalation."
pubDate: "2025-09-10"
slug: "htb-writeup-cms-sqli-and-usr-local-path-hijack"
category: "Web"
series: "hackthebox"
seriesOrder: 32
difficulty: "Intermediate"
tags: ["hackthebox","web","sql-injection","permissions","priv-esc"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Hack The Box — Writeup: Group-Writable `/usr/local/bin` PATH Hijacking**, focusing on **Auditing `PATH` precedence, `staff` group permissions, and SSH login hooks** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Overview & Security Context

Examining how `staff` group write access on `/usr/local/bin` combined with root SSH PAM login hooks leads to privilege escalation.

### Root Cause & Core Principle
When a non-root group (`staff`) can create binaries in `/usr/local/bin`—which precedes `/usr/bin` in root `PATH`—any unqualified command run by root gets hijacked.

| Field | Detail |
|---|---|
| **Core Focus** | Auditing `PATH` precedence, `staff` group permissions, and SSH login hooks |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#hackthebox` · `#web` · `#sql-injection` · `#permissions` · `#priv-esc` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Audit every directory in PATH for non-root ownership or group/world write bits
echo "$PATH" | tr ':' '\n' | xargs -r ls -ld
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Keep `/usr/local/bin` and `/usr/local/sbin` owned by `root:root` with mode `0755` (remove group write).
- **Action:** Always specify full binary paths (`/usr/bin/run-parts`) in PAM scripts, cron jobs, and systemd units.
- **Action:** Monitor SSH login hooks and `PATH` directories for newly created executables.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
