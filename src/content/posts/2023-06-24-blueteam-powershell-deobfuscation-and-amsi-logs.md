---
title: "CyberDefenders — PowerShell Script Block Logging (EID 4104) & Deobfuscation"
description: "Recovering decoded malicious payloads automatically from PowerShell Operational Event ID 4104 and safely analyzing obfuscated strings."
pubDate: "2023-06-24"
slug: "blueteam-powershell-deobfuscation-and-amsi-logs"
category: "Forensics"
series: "blueteam"
seriesOrder: 19
difficulty: "Intermediate"
tags: ["cyberdefenders","blue-team","windows-logs","yara","threat-hunting"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **CyberDefenders — PowerShell Script Block Logging (EID 4104) & Deobfuscation**, focusing on **PowerShell 4104 Script Block telemetry, Constrained Language Mode, and safe static decoding** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## 1. Overview & Security Context

Recovering decoded malicious payloads automatically from PowerShell Operational Event ID 4104 and safely analyzing obfuscated strings.

### Root Cause & Core Principle
Base64 `-EncodedCommand` and string-concatenation obfuscation hide malicious download cradles on the command line, yet PowerShell logs the unpacked script block in EID 4104.

| Field | Detail |
|---|---|
| **Core Focus** | PowerShell 4104 Script Block telemetry, Constrained Language Mode, and safe static decoding |
| **Difficulty** | Intermediate |
| **Category** | Forensics |
| **Tags** | `#cyberdefenders` · `#blue-team` · `#windows-logs` · `#yara` · `#threat-hunting` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Safely decode a UTF-16LE PowerShell -EncodedCommand string without executing PowerShell
import base64
raw_b64 = "RwBlAHQALQBEAGEAdABlAA=="
print(base64.b64decode(raw_b64).decode("utf-16le"))
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Enable PowerShell Script Block Logging (4104) and Module Logging (4103) via GPO across all endpoints.
- **Action:** Deploy Windows Defender Application Control (WDAC) to enforce PowerShell Constrained Language Mode.
- **Action:** Always decode `-EncodedCommand` statically in Python—never execute unknown samples to print them.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
