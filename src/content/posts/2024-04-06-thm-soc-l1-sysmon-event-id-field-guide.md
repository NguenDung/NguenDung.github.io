---
title: "TryHackMe — Sysmon Field Guide: High-Value Event IDs & Config Tuning"
description: "Tuning SwiftOnSecurity/Olaf Hartong Sysmon configs to capture Event IDs 1, 3, 7, 8, 10, 11, 13, and 22 with minimal log noise."
pubDate: "2024-04-06"
slug: "thm-soc-l1-sysmon-event-id-field-guide"
category: "Forensics"
series: "tryhackme"
seriesOrder: 33
difficulty: "Intermediate"
tags: ["tryhackme","sysmon","windows-logs","blue-team","sigma"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **TryHackMe — Sysmon Field Guide: High-Value Event IDs & Config Tuning**, focusing on **Sysmon telemetry coverage across process creation, LSASS access (10), and DNS queries (22)** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Overview & Security Context

Tuning SwiftOnSecurity/Olaf Hartong Sysmon configs to capture Event IDs 1, 3, 7, 8, 10, 11, 13, and 22 with minimal log noise.

### Root Cause & Core Principle
Default Windows logs omit DLL loads, cross-process memory reads (LSASS), and per-process DNS lookups that are critical for detecting modern post-exploitation.

| Field | Detail |
|---|---|
| **Core Focus** | Sysmon telemetry coverage across process creation, LSASS access (10), and DNS queries (22) |
| **Difficulty** | Intermediate |
| **Category** | Forensics |
| **Tags** | `#tryhackme` · `#sysmon` · `#windows-logs` · `#blue-team` · `#sigma` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```xml
<!-- Sysmon Event ID 10 rule focusing on non-system access to lsass.exe -->
<ProcessAccess onmatch="include">
  <TargetImage condition="is">C:\Windows\system32\lsass.exe</TargetImage>
</ProcessAccess>
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Deploy a modular Sysmon configuration covering EIDs 1, 3, 8, 10, 11, 12/13, 15, and 22.
- **Action:** Monitor Sysmon EID 10 (`GrantedAccess` 0x1010/0x1410) against `lsass.exe` for credential dumping.
- **Action:** Exclude known noisy AV/monitoring hashes carefully so legitimate alerts stay visible.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
