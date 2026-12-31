---
title: "Hack The Box — Forest: AS-REP Roasting & Exchange ACL Hardening"
description: "Auditing `DONT_REQ_PREAUTH` accounts, nested Exchange Windows Permissions WriteDACL paths, and DCSync replication privileges in AD."
pubDate: "2025-07-19"
slug: "htb-forest-asrep-roasting-and-dcsync-defense"
category: "Linux"
series: "hackthebox"
seriesOrder: 28
difficulty: "Intermediate"
tags: ["hackthebox","active-directory","windows-logs","blue-team","threat-hunting"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Hack The Box — Forest: AS-REP Roasting & Exchange ACL Hardening**, focusing on **Kerberos pre-authentication enforcement and auditing DCSync replication ACLs** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## 1. Overview & Security Context

Auditing `DONT_REQ_PREAUTH` accounts, nested Exchange Windows Permissions WriteDACL paths, and DCSync replication privileges in AD.

### Root Cause & Core Principle
Disabling Kerberos pre-authentication allows offline cracking of AS-REP tickets, while over-privileged Exchange groups can grant themselves `Replicating Directory Changes All`.

| Field | Detail |
|---|---|
| **Core Focus** | Kerberos pre-authentication enforcement and auditing DCSync replication ACLs |
| **Difficulty** | Intermediate |
| **Category** | Linux |
| **Tags** | `#hackthebox` · `#active-directory` · `#windows-logs` · `#blue-team` · `#threat-hunting` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```powershell
# Find any Active Directory user with Kerberos Pre-Authentication disabled
Get-ADUser -Filter {DoesNotRequirePreAuth -eq $true} -Properties DoesNotRequirePreAuth |
  Select-Object SamAccountName, Enabled
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Keep Kerberos pre-authentication enabled on every Active Directory account.
- **Action:** Audit domain root ACLs regularly with BloodHound/PingCastle for unexpected `WriteDACL` or DCSync rights.
- **Action:** Monitor Event ID 4662 for non-DC principals requesting directory replication GUIDs.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
