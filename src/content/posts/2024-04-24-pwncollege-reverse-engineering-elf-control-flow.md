---
title: "pwn.college — Reverse Engineering Basics: ELF Sections & Control Flow Graphs"
description: "Navigating ELF headers, PLT/GOT entries, string tables, and decompiled control-flow graphs in Ghidra to recover custom file parsers and validation routines."
pubDate: "2024-04-24"
slug: "pwncollege-reverse-engineering-elf-control-flow"
category: "Reverse Engineering"
series: "pwncollege"
seriesOrder: 4
difficulty: "Intermediate"
tags: ["pwncollege", "reverse-engineering", "ghidra", "elf-internals", "x86-64", "sql-injection", "threat-hunting"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **pwn.college — Reverse Engineering Basics: ELF Sections & Control Flow Graphs**, focusing on **Static ELF triage, symbol recovery, and structured decompilation** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Core Concept & Architecture

Navigating ELF headers, PLT/GOT entries, string tables, and decompiled control-flow graphs in Ghidra to recover custom file parsers and validation routines.

### Why This Matters in Practice
Stripped binaries hide function names, so analysts must reconstruct intent from syscalls, string cross-references, and loop invariants.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Static ELF triage, symbol recovery, and structured decompilation |
| **Difficulty** | Intermediate |
| **Key Tags** | `#pwncollege` · `#reverse-engineering` · `#ghidra` · `#elf-internals` · `#x86-64` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```bash
# First-60-seconds static ELF triage
file ./challenge
readelf -hS ./challenge | head -n 40
strings -n 6 ./challenge | head -n 30
nm -D ./challenge 2>/dev/null || readelf -r ./challenge
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Start from main/entry and trace imported library calls (read, memcmp, strcmp).
- **Check:** Rename variables and structs in Ghidra as soon as types become clear.
- **Check:** Cross-check decompiler assumptions against the raw disassembly.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/homelab/Suiw.gif)
