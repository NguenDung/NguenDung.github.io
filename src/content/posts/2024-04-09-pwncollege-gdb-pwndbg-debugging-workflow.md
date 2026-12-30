---
title: "pwn.college — Debugging Refresher: GDB, Breakpoints & Stack Inspection"
description: "Practical GDB & pwndbg workflow for inspecting registers, memory mappings, function frames, watchpoints, and core dumps without guesswork."
pubDate: "2024-04-09"
slug: "pwncollege-gdb-pwndbg-debugging-workflow"
category: "Reverse Engineering"
series: "pwncollege"
seriesOrder: 3
difficulty: "Beginner"
tags: ["pwncollege", "gdb", "reverse-engineering", "x86-64", "elf-internals", "sql-injection", "heap"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **pwn.college — Debugging Refresher: GDB, Breakpoints & Stack Inspection**, focusing on **Dynamic binary inspection using breakpoints, watchpoints, and vmmap** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## 1. Core Concept & Architecture

Practical GDB & pwndbg workflow for inspecting registers, memory mappings, function frames, watchpoints, and core dumps without guesswork.

### Why This Matters in Practice
Static reading alone misses runtime heap addresses, dynamic library resolution, and complex loop states.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Dynamic binary inspection using breakpoints, watchpoints, and vmmap |
| **Difficulty** | Beginner |
| **Key Tags** | `#pwncollege` · `#gdb` · `#reverse-engineering` · `#x86-64` · `#elf-internals` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```bash
# Essential GDB inspection commands for ELF debugging
gdb -q ./target
(gdb) set disassembly-flavor intel
(gdb) starti
(gdb) info proc mappings
(gdb) x/16gx $rsp
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Use watchpoints to catch the exact instruction mutating a critical variable.
- **Check:** Inspect /proc/<pid>/maps or vmmap to confirm RW/RX segment permissions.
- **Check:** Compare compiled binaries with debug symbols (-g) when studying compiler behavior.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/markdown/suii.gif)
