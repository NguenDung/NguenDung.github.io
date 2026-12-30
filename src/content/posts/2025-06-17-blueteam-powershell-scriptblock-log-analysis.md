---
title: "CyberDefenders — PowerShell ScriptBlock Logging (Event 4104) Investigation"
description: "Enabling and analyzing PowerShell Event ID 4104, Constrained Language Mode, and AMSI telemetry to catch obfuscated scripts during SOC triage."
pubDate: "2025-06-17"
slug: "blueteam-powershell-scriptblock-log-analysis"
category: "Forensics"
series: "blueteam"
seriesOrder: 3
difficulty: "Intermediate"
tags: ["cyberdefenders", "blue-team", "windows-logs", "sigma", "threat-hunting", "forensics", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **CyberDefenders — PowerShell ScriptBlock Logging (Event 4104) Investigation**, focusing on **PowerShell deobfuscation telemetry via Event ID 4104 and AMSI** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Core Concept & Architecture

Enabling and analyzing PowerShell Event ID 4104, Constrained Language Mode, and AMSI telemetry to catch obfuscated scripts during SOC triage.

### Why This Matters in Practice
Command-line logging alone hides multi-layer Base64 or string-reordered scripts unless ScriptBlock Logging captures the decoded runtime block.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | PowerShell deobfuscation telemetry via Event ID 4104 and AMSI |
| **Difficulty** | Intermediate |
| **Key Tags** | `#cyberdefenders` · `#blue-team` · `#windows-logs` · `#sigma` · `#threat-hunting` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```powershell
# Query recent PowerShell ScriptBlock logs (Event 4104) for investigation
Get-WinEvent -FilterHashtable @{
  LogName = 'Microsoft-Windows-PowerShell/Operational'
  Id = 4104
} -MaxEvents 25 | Select-Object TimeCreated, Message
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Enable PowerShell Module, ScriptBlock (4104), and Transcription logging via GPO.
- **Check:** Enforce Constrained Language Mode on standard user endpoints.
- **Check:** Forward Operational PowerShell logs into your SIEM with Sigma alerting.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
