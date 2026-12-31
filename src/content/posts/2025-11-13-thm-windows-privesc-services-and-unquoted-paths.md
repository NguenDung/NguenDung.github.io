---
title: "TryHackMe — Windows PrivEsc: Service ACLs, Unquoted Paths & Token Rights"
description: "Auditing Windows service binary permissions, unquoted service paths with spaces, `AlwaysInstallElevated`, and `SeImpersonatePrivilege` exposure."
pubDate: "2025-11-13"
slug: "thm-windows-privesc-services-and-unquoted-paths"
category: "Linux"
series: "tryhackme"
seriesOrder: 25
difficulty: "Intermediate"
tags: ["tryhackme","active-directory","priv-esc","windows-logs","blue-team"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **TryHackMe — Windows PrivEsc: Service ACLs, Unquoted Paths & Token Rights**, focusing on **Windows service hardening, registry policy checks, and privileged token auditing** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## 1. Overview & Security Context

Auditing Windows service binary permissions, unquoted service paths with spaces, `AlwaysInstallElevated`, and `SeImpersonatePrivilege` exposure.

### Root Cause & Core Principle
Unquoted service paths containing spaces and writable service registry keys allow local users to hijack SYSTEM service startup.

| Field | Detail |
|---|---|
| **Core Focus** | Windows service hardening, registry policy checks, and privileged token auditing |
| **Difficulty** | Intermediate |
| **Category** | Linux |
| **Tags** | `#tryhackme` · `#active-directory` · `#priv-esc` · `#windows-logs` · `#blue-team` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```powershell
# Audit Windows services with unquoted executable paths containing spaces
Get-CimInstance Win32_Service |
  Where-Object { $_.PathName -and $_.PathName -notmatch '^"' -and $_.PathName -match ' ' -and $_.PathName -notmatch '^C:\Windows\' } |
  Select-Object Name, StartMode, PathName
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Quote every service `ImagePath` containing spaces and lock down ACLs on service binaries and registry keys.
- **Action:** Keep `AlwaysInstallElevated` disabled (`0`) in both HKLM and HKCU policies.
- **Action:** Audit `whoami /priv` on service accounts and remove unnecessary `SeImpersonate`/`SeBackup` rights.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
