---
title: "picoCTF 2025 — Event-Viewing: Hunting Persistence in Windows EVTX Logs"
description: "Reconstructing software installation, Run-key registry persistence, and forced shutdown events from Windows `.evtx` event logs."
pubDate: "2026-05-26"
slug: "picoctf-2025-event-viewing-windows-evtx-triage"
category: "Forensics"
series: "picoctf"
seriesOrder: 106
difficulty: "Intermediate"
tags: ["picoctf","forensics","windows-logs","threat-hunting","blue-team"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2025 — Event-Viewing: Hunting Persistence in Windows EVTX Logs**, focusing on **Windows Security/System/Application Event ID correlation for persistence timelines** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## 1. Overview & Security Context

Reconstructing software installation, Run-key registry persistence, and forced shutdown events from Windows `.evtx` event logs.

### Root Cause & Core Principle
Malicious installers leave correlated trails across MSI installation logs (1033/1042), registry/service creation events (4657/7045), and unexpected shutdown triggers (1074).

| Field | Detail |
|---|---|
| **Core Focus** | Windows Security/System/Application Event ID correlation for persistence timelines |
| **Difficulty** | Intermediate |
| **Category** | Forensics |
| **Tags** | `#picoctf` · `#forensics` · `#windows-logs` · `#threat-hunting` · `#blue-team` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```powershell
# Filter high-signal installation, persistence, and shutdown events from an exported .evtx file
Get-WinEvent -Path .Windows_Logs.evtx |
  Where-Object { $_.Id -in 1033, 1074, 4657, 4688, 7045 } |
  Select-Object TimeCreated, Id, ProviderName, Message -First 25
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Enable PowerShell Script Block Logging (4104), Process Creation with command lines (4688), and Sysmon.
- **Action:** Centralize Windows Event Forwarding (WEF) so attackers cannot erase local `.evtx` trails.
- **Action:** Build Sigma rules for Registry Run key modifications and suspicious MSI executions.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
