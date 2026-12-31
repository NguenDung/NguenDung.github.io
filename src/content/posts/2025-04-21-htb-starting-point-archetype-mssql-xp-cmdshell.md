---
title: "Hack The Box — Archetype: SMB Config Leaks & MSSQL Hardening"
description: "Analyzing exposed SMB backup shares leaking database credentials and hardening MSSQL against `xp_cmdshell` abuse."
pubDate: "2025-04-21"
slug: "htb-starting-point-archetype-mssql-xp-cmdshell"
category: "Linux"
series: "hackthebox"
seriesOrder: 21
difficulty: "Beginner"
tags: ["hackthebox","networking","nmap","active-directory","blue-team"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Hack The Box — Archetype: SMB Config Leaks & MSSQL Hardening**, focusing on **Anonymous SMB share auditing, cleartext backup credential exposure, and MSSQL least privilege** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## 1. Overview & Security Context

Analyzing exposed SMB backup shares leaking database credentials and hardening MSSQL against `xp_cmdshell` abuse.

### Root Cause & Core Principle
Anonymous SMB access to backup shares exposes database `sa` credentials, while enabled `xp_cmdshell` converts DB admin access into OS command execution.

| Field | Detail |
|---|---|
| **Core Focus** | Anonymous SMB share auditing, cleartext backup credential exposure, and MSSQL least privilege |
| **Difficulty** | Beginner |
| **Category** | Linux |
| **Tags** | `#hackthebox` · `#networking` · `#nmap` · `#active-directory` · `#blue-team` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```sql
-- Disable xp_cmdshell and audit high-privilege SQL Server roles
EXEC sp_configure 'show advanced options', 1; RECONFIGURE;
EXEC sp_configure 'xp_cmdshell', 0; RECONFIGURE;
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Disable anonymous SMB guest access and enforce SMB signing across Windows servers.
- **Action:** Keep `xp_cmdshell` disabled and run SQL Server under a dedicated low-privilege gMSA.
- **Action:** Never store plaintext database credentials inside shared backup config files.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
