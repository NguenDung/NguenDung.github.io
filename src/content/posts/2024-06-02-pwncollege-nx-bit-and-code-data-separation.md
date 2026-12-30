---
title: "pwn.college — NX/DEP, W^X Memory Policies & Code-Data Separation"
description: "Why executable stacks were historically hazardous, how hardware NX bits enforce W^X page permissions, and how to audit ELF GNU_STACK flags."
pubDate: "2024-06-02"
slug: "pwncollege-nx-bit-and-code-data-separation"
category: "Pwn"
series: "pwncollege"
seriesOrder: 6
difficulty: "Intermediate"
tags: ["pwncollege", "pwn", "shellcode", "mitigations", "elf-internals", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **pwn.college — NX/DEP, W^X Memory Policies & Code-Data Separation**, focusing on **Hardware page-table NX enforcement and strict W^X memory protection** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Core Concept & Architecture

Why executable stacks were historically hazardous, how hardware NX bits enforce W^X page permissions, and how to audit ELF GNU_STACK flags.

### Why This Matters in Practice
Memory pages mapped simultaneously writable and executable (RWX) violate code integrity by allowing data buffers to execute as instructions.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Hardware page-table NX enforcement and strict W^X memory protection |
| **Difficulty** | Intermediate |
| **Key Tags** | `#pwncollege` · `#pwn` · `#shellcode` · `#mitigations` · `#elf-internals` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```bash
# Verify no executable stack (RWE) exists in compiled ELF binaries
readelf -lW ./app | grep -E 'GNU_STACK|LOAD'
# Expected GNU_STACK flag: RW (never RWE)
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Ensure linker flags include -Wl,-z,noexecstack on all native binaries.
- **Check:** Audit JIT compilers and shared libraries so RWX mappings are minimized or W^X transitioned.
- **Check:** Verify checksec reports NX enabled across every production artifact.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
