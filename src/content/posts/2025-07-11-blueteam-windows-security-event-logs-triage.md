---
title: "CyberDefenders — Windows Event Logs (4624, 4625, 4688, 7045) Investigation"
description: "Correlating Windows logon types, failed authentication bursts, process creation command lines, and newly installed services during incident response."
pubDate: "2025-07-11"
slug: "blueteam-windows-security-event-logs-triage"
category: "Forensics"
series: "blueteam"
seriesOrder: 4
difficulty: "Beginner"
tags: ["cyberdefenders", "blue-team", "windows-logs", "forensics", "threat-hunting", "sql-injection", "active-directory"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **CyberDefenders — Windows Event Logs (4624, 4625, 4688, 7045) Investigation**, focusing on **High-signal Windows Security & System Event IDs for timeline triage** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## 1. Core Concept & Architecture

Correlating Windows logon types, failed authentication bursts, process creation command lines, and newly installed services during incident response.

### Why This Matters in Practice
Without process command-line auditing (4688) and logon-type correlation (Type 3 Network vs Type 10 RDP), lateral movement blends into noise.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | High-signal Windows Security & System Event IDs for timeline triage |
| **Difficulty** | Beginner |
| **Key Tags** | `#cyberdefenders` · `#blue-team` · `#windows-logs` · `#forensics` · `#threat-hunting` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```text
# Core Windows Event IDs to prioritize first
4624 / 4625 : Successful / Failed Logon (inspect LogonType 3, 10 & Source IP)
4688        : New Process Created (enable "Include command line in process creation")
4698 / 7045 : Scheduled Task Created / New Service Installed (persistence check)
1102        : Security Audit Log Cleared (immediate high-priority alert)
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Enable command-line logging for Event 4688 across workstations and servers.
- **Check:** Alert immediately on Event 1102 (log clearing) and unexpected Event 7045 service installs.
- **Check:** Correlate Type 3 network logons with source workstation names and Kerberos tickets.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
