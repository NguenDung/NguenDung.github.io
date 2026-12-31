---
title: "picoCTF 2025 — PIE Time: Understanding Position-Independent Executables"
description: "Calculating relative symbol offsets inside PIE binaries and why info-leaks defeat ASLR unless paired with CFI and memory safety."
pubDate: "2026-04-14"
slug: "picoctf-2025-pie-time-aslr-offset-math"
category: "Pwn"
series: "picoctf"
seriesOrder: 103
difficulty: "Intermediate"
tags: ["picoctf","pwn","mitigations","elf-internals","gdb"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2025 — PIE Time: Understanding Position-Independent Executables**, focusing on **PIE base-address randomization, constant intra-binary symbol offsets, and info-leak impact** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Overview & Security Context

Calculating relative symbol offsets inside PIE binaries and why info-leaks defeat ASLR unless paired with CFI and memory safety.

### Root Cause & Core Principle
PIE randomizes the base load address per run, but distances between symbols (`win - main`) remain constant—so a single pointer leak reveals the entire binary layout.

| Field | Detail |
|---|---|
| **Core Focus** | PIE base-address randomization, constant intra-binary symbol offsets, and info-leak impact |
| **Difficulty** | Intermediate |
| **Category** | Pwn |
| **Tags** | `#picoctf` · `#pwn` · `#mitigations` · `#elf-internals` · `#gdb` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Compute runtime target address from a leaked symbol pointer and static ELF offset
from pwn import ELF
elf = ELF("./vuln", checksec=False)
pie_base = leaked_main - elf.symbols["main"]
win_addr = pie_base + elf.symbols["win"]
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Never print raw heap, stack, or code pointers to untrusted users or error logs.
- **Action:** Combine PIE + ASLR with stack canaries, Full RELRO, and Control-Flow Integrity (CFI).
- **Action:** Adopt memory-safe languages (Rust/Go) for parsers handling untrusted network bytes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
