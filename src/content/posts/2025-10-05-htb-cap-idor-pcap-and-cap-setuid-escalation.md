---
title: "Hack The Box — Cap: PCAP IDOR Leaks & Auditing Linux `cap_setuid`"
description: "Why unauthenticated capture downloads leak cleartext FTP/HTTP credentials and how stray `cap_setuid+ep` on Python grants instant root."
pubDate: "2025-10-05"
slug: "htb-cap-idor-pcap-and-cap-setuid-escalation"
category: "Linux"
series: "hackthebox"
seriesOrder: 34
difficulty: "Beginner"
tags: ["hackthebox","linux","idor","wireshark","priv-esc"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Hack The Box — Cap: PCAP IDOR Leaks & Auditing Linux `cap_setuid`**, focusing on **Access control on diagnostic PCAP exports and auditing Linux file capabilities (`getcap`)** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Overview & Security Context

Why unauthenticated capture downloads leak cleartext FTP/HTTP credentials and how stray `cap_setuid+ep` on Python grants instant root.

### Root Cause & Core Principle
Predictable `/data/0` capture IDs expose other users’ packet traces, and assigning `cap_setuid+ep` to `/usr/bin/python3` lets any user call `os.setuid(0)`.

| Field | Detail |
|---|---|
| **Core Focus** | Access control on diagnostic PCAP exports and auditing Linux file capabilities (`getcap`) |
| **Difficulty** | Beginner |
| **Category** | Linux |
| **Tags** | `#hackthebox` · `#linux` · `#idor` · `#wireshark` · `#priv-esc` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Audit all Linux binaries with extended file capabilities
getcap -r / 2>/dev/null
# Remove dangerous capability from interpreter binary
sudo setcap -r /usr/bin/python3
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Authenticate and authorize every diagnostic/PCAP download endpoint and prefer TLS/SFTP over cleartext FTP.
- **Action:** Never assign `cap_setuid`, `cap_dac_override`, or `cap_sys_admin` to general-purpose interpreters.
- **Action:** Include `getcap -r /` in baseline CIS Linux host compliance checks.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
