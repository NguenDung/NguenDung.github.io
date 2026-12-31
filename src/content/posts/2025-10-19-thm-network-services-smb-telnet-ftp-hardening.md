---
title: "TryHackMe — Network Services: Auditing SMB, Telnet & FTP Exposure"
description: "Enumerating legacy network daemons systematically and replacing cleartext protocols with SSH, SFTP, and signed SMBv3."
pubDate: "2025-10-19"
slug: "thm-network-services-smb-telnet-ftp-hardening"
category: "Linux"
series: "tryhackme"
seriesOrder: 23
difficulty: "Beginner"
tags: ["tryhackme","networking","nmap","linux","blue-team"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **TryHackMe — Network Services: Auditing SMB, Telnet & FTP Exposure**, focusing on **Service enumeration fundamentals and migrating cleartext services to encrypted alternatives** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## 1. Overview & Security Context

Enumerating legacy network daemons systematically and replacing cleartext protocols with SSH, SFTP, and signed SMBv3.

### Root Cause & Core Principle
Cleartext Telnet/FTP and misconfigured anonymous SMB shares expose credentials and internal files across local segments.

| Field | Detail |
|---|---|
| **Core Focus** | Service enumeration fundamentals and migrating cleartext services to encrypted alternatives |
| **Difficulty** | Beginner |
| **Category** | Linux |
| **Tags** | `#tryhackme` · `#networking` · `#nmap` · `#linux` · `#blue-team` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Confirm SMB protocol minimum version and signing requirement in smb.conf
testparm -s 2>/dev/null | grep -iE "min protocol|signing|guest"
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Disable Telnet and plain FTP entirely; standardize on SSH/SFTP with key authentication.
- **Action:** Enforce `server min protocol = SMB3` and `server signing = mandatory` in Samba.
- **Action:** Restrict internal file shares via host firewalls and least-privilege ACLs.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
