---
title: "TryHackMe — Splunk & SIEM Basics: High-Signal Threat Hunting Queries"
description: "Structuring fast Splunk SPL queries to baseline normal host processes, spot encoded PowerShell, and correlate outbound beaconing."
pubDate: "2024-03-12"
slug: "thm-soc-l1-splunk-basics-and-kql-hunting"
category: "Forensics"
series: "tryhackme"
seriesOrder: 31
difficulty: "Beginner"
tags: ["tryhackme","blue-team","threat-hunting","windows-logs","sigma"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **TryHackMe — Splunk & SIEM Basics: High-Signal Threat Hunting Queries**, focusing on **SIEM search optimization, rare parent-child process hunting, and baseline filtering** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Overview & Security Context

Structuring fast Splunk SPL queries to baseline normal host processes, spot encoded PowerShell, and correlate outbound beaconing.

### Root Cause & Core Principle
Ad-hoc wildcard SIEM searches miss subtle attacker activity buried in noisy logs unless analysts pivot on rare parent-child process trees and network outliers.

| Field | Detail |
|---|---|
| **Core Focus** | SIEM search optimization, rare parent-child process hunting, and baseline filtering |
| **Difficulty** | Beginner |
| **Category** | Forensics |
| **Tags** | `#tryhackme` · `#blue-team` · `#threat-hunting` · `#windows-logs` · `#sigma` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```sql
index=windows EventCode=4688
| eval parent=lower(ParentProcessName), child=lower(NewProcessName)
| where match(parent, "(winword|excel|outlook)\.exe$") AND match(child, "(powershell|cmd|wscript|mshta)\.exe$")
| stats count values(CommandLine) by ComputerName, parent, child
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Index fields cleanly and always scope SIEM searches by time range, index, and sourcetype first.
- **Action:** Hunt for anomalous Office → script interpreter process chains and base64-encoded command lines.
- **Action:** Convert proven ad-hoc hunt queries into scheduled Sigma/SIEM correlation alerts.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
