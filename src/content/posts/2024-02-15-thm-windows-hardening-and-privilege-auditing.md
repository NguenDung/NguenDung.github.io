---
title: "TryHackMe — Windows Privilege Auditing: Services, Scheduled Tasks & ACLs"
description: "Auditing Windows service binary permissions, unquoted service paths, scheduled tasks, and token privileges to close local escalation gaps."
pubDate: "2024-02-15"
slug: "thm-windows-hardening-and-privilege-auditing"
category: "Linux"
series: "tryhackme"
seriesOrder: 15
difficulty: "Intermediate"
tags: ["tryhackme", "priv-esc", "windows-logs", "permissions", "blue-team", "linux"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **TryHackMe — Windows Privilege Auditing: Services, Scheduled Tasks & ACLs**, breaking down **Windows DACL auditing, service path quoting, and least-privilege tokens** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Overview & Technical Context

Auditing Windows service binary permissions, unquoted service paths, scheduled tasks, and token privileges to close local escalation gaps.

### Root Cause & Security Principle
World-writable service folders, unquoted spaces in ImagePath values, and overly broad user token privileges expose Windows hosts to local privilege escalation.

| Field | Detail |
|---|---|
| **Core Focus** | Windows DACL auditing, service path quoting, and least-privilege tokens |
| **Difficulty** | Intermediate |
| **Tags** | `#tryhackme` · `#priv-esc` · `#windows-logs` · `#permissions` · `#blue-team` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```powershell
# Audit Windows services for unquoted paths containing spaces
Get-CimInstance Win32_Service |
  Where-Object { $_.PathName -and $_.PathName -notmatch '^"' -and $_.PathName -match ' ' } |
  Select-Object Name, StartMode, PathName
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Quote every Windows service ImagePath and lock NTFS ACLs on Program Files subfolders.
- **Action:** Run non-system services under dedicated least-privilege service accounts.
- **Action:** Audit SeImpersonatePrivilege and scheduled task folders during endpoint hardening.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/homelab/Suiw.gif)
