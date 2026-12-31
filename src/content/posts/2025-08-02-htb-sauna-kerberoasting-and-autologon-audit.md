---
title: "Hack The Box — Sauna: AD Username Enumeration, WinRM & AutoLogon Risks"
description: "Understanding Kerberos user enumeration hygiene, WinRM access restrictions, and removing cleartext Windows AutoLogon registry secrets."
pubDate: "2025-08-02"
slug: "htb-sauna-kerberoasting-and-autologon-audit"
category: "Linux"
series: "hackthebox"
seriesOrder: 29
difficulty: "Intermediate"
tags: ["hackthebox","active-directory","windows-logs","priv-esc","blue-team"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Hack The Box — Sauna: AD Username Enumeration, WinRM & AutoLogon Risks**, focusing on **WinRM group scoping, cleartext Winlogon registry credentials, and BloodHound attack paths** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## 1. Overview & Security Context

Understanding Kerberos user enumeration hygiene, WinRM access restrictions, and removing cleartext Windows AutoLogon registry secrets.

### Root Cause & Core Principle
Cleartext `DefaultPassword` keys under `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon` and overly broad `Remote Management Users` membership enable lateral pivots.

| Field | Detail |
|---|---|
| **Core Focus** | WinRM group scoping, cleartext Winlogon registry credentials, and BloodHound attack paths |
| **Difficulty** | Intermediate |
| **Category** | Linux |
| **Tags** | `#hackthebox` · `#active-directory` · `#windows-logs` · `#priv-esc` · `#blue-team` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```powershell
# Check for risky plaintext AutoLogon credentials in the Windows Registry
Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon" |
  Select-Object AutoAdminLogon, DefaultUserName, DefaultPassword
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Never store `DefaultPassword` in Winlogon registry keys—use LSA Secrets or kiosk policies.
- **Action:** Restrict `Remote Management Users` (WinRM 5985/5986) strictly to bastion jump hosts over HTTPS.
- **Action:** Enforce strong 20+ character passphrases for all service accounts and rotate to gMSAs.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
