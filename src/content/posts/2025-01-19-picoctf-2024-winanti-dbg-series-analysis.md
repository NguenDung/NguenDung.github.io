---
title: "picoCTF 2024 — WinAntiDbg 0x100–0x300: PEB & Debugger Detection"
description: "Dissecting Windows `IsDebuggerPresent`, `OutputDebugString`, and child-process anti-debugging checks in static and dynamic reverse engineering."
pubDate: "2025-01-19"
slug: "picoctf-2024-winanti-dbg-series-analysis"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 95
difficulty: "Advanced"
tags: ["picoctf","reverse-engineering","anti-debugging","ghidra","gdb"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2024 — WinAntiDbg 0x100–0x300: PEB & Debugger Detection**, focusing on **Windows PEB `BeingDebugged` flag checks, timing deltas, and clean static patching analysis** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## 1. Overview & Security Context

Dissecting Windows `IsDebuggerPresent`, `OutputDebugString`, and child-process anti-debugging checks in static and dynamic reverse engineering.

### Root Cause & Core Principle
Anti-debugging tricks detect attached debuggers via OS APIs (`IsDebuggerPresent`, `NtQueryInformationProcess`), which analysts neutralize by inspecting control flow statically.

| Field | Detail |
|---|---|
| **Core Focus** | Windows PEB `BeingDebugged` flag checks, timing deltas, and clean static patching analysis |
| **Difficulty** | Advanced |
| **Category** | Reverse Engineering |
| **Tags** | `#picoctf` · `#reverse-engineering` · `#anti-debugging` · `#ghidra` · `#gdb` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Inspect Windows PE imports quickly with pefile to spot anti-debugging APIs
import pefile
pe = pefile.PE("sample.exe")
for entry in pe.DIRECTORY_ENTRY_IMPORT:
    for imp in entry.imports:
        if imp.name and b"Debug" in imp.name:
            print(entry.dll.decode(), imp.name.decode())
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Inspect PE import tables (`IsDebuggerPresent`, `CheckRemoteDebuggerPresent`) before dynamic execution.
- **Action:** Always detonate unknown Windows binaries inside isolated, snapshot-backed analysis VMs.
- **Action:** Recognize that anti-debugging slows triage slightly but never replaces server-side authorization.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
