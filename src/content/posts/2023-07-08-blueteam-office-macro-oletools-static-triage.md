---
title: "CyberDefenders — Malicious Office Document Triage with `olevba` & `mraptor`"
description: "Extracting VBA macros, auto-execution triggers (`AutoOpen`), and external template injection links from Office documents safely without opening Word."
pubDate: "2023-07-08"
slug: "blueteam-office-macro-oletools-static-triage"
category: "Forensics"
series: "blueteam"
seriesOrder: 20
difficulty: "Intermediate"
tags: ["cyberdefenders","forensics","phishing","yara","blue-team"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **CyberDefenders — Malicious Office Document Triage with `olevba` & `mraptor`**, focusing on **Static OLE/OOXML macro inspection and neutralizing macro-based initial access** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Overview & Security Context

Extracting VBA macros, auto-execution triggers (`AutoOpen`), and external template injection links from Office documents safely without opening Word.

### Root Cause & Core Principle
Legacy Office macros and remote DOTM template injection execute arbitrary scripts immediately if users click "Enable Content".

| Field | Detail |
|---|---|
| **Core Focus** | Static OLE/OOXML macro inspection and neutralizing macro-based initial access |
| **Difficulty** | Intermediate |
| **Category** | Forensics |
| **Tags** | `#cyberdefenders` · `#forensics` · `#phishing` · `#yara` · `#blue-team` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Inspect Office document macros and suspicious auto-exec behaviors statically
olevba --decode --deobf sample.docm
mraptor sample.docm
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Block internet-originated Office macros by default (Mark-of-the-Web + Attack Surface Reduction rules).
- **Action:** Inspect `word/_rels/settings.xml.rels` inside `.docx` ZIP archives for remote template URLs.
- **Action:** Block Office apps from spawning child processes (`cmd.exe`, `powershell.exe`, `mshta.exe`) via EDR/ASR.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
