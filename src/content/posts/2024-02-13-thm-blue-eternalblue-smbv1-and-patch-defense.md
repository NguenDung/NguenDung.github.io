---
title: "TryHackMe — Blue: Disabling SMBv1 & Detecting MS17-010 Lateral Movement"
description: "Why legacy SMBv1 enabled wormable kernel RCE (EternalBlue) and how to verify SMBv1 removal and detect anomalous SMB probes."
pubDate: "2024-02-13"
slug: "thm-blue-eternalblue-smbv1-and-patch-defense"
category: "Forensics"
series: "tryhackme"
seriesOrder: 29
difficulty: "Beginner"
tags: ["tryhackme","networking","blue-team","windows-logs","nmap"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **TryHackMe — Blue: Disabling SMBv1 & Detecting MS17-010 Lateral Movement**, focusing on **SMBv1 deprecation, network segmentation, and Suricata/Zeek SMB telemetry** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Overview & Security Context

Why legacy SMBv1 enabled wormable kernel RCE (EternalBlue) and how to verify SMBv1 removal and detect anomalous SMB probes.

### Root Cause & Core Principle
Leaving deprecated SMBv1 enabled on unpatched Windows hosts exposes kernel-mode buffer overflows reachable over port 445 without authentication.

| Field | Detail |
|---|---|
| **Core Focus** | SMBv1 deprecation, network segmentation, and Suricata/Zeek SMB telemetry |
| **Difficulty** | Beginner |
| **Category** | Forensics |
| **Tags** | `#tryhackme` · `#networking` · `#blue-team` · `#windows-logs` · `#nmap` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```powershell
# Verify SMBv1 is disabled on Windows Server / Workstation
Get-SmbServerConfiguration | Select-Object EnableSMB1Protocol, EnableSMB2Protocol, RequireSecuritySignature
Set-SmbServerConfiguration -EnableSMB1Protocol $false -Force
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Disable SMBv1 completely across every Windows host and NAS appliance.
- **Action:** Block TCP 445 at network boundaries and restrict workstation-to-workstation SMB traffic.
- **Action:** Deploy IDS signatures and Zeek `smb_files.log` monitoring to spot lateral scanning immediately.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
