---
title: "pwn.college — Code Reuse Concepts, ASLR Entropy & Control-Flow Integrity"
description: "How Address Space Layout Randomization (ASLR), PIE, Intel CET Shadow Stacks, and Clang CFI defend binaries against return-oriented control-flow hijacking."
pubDate: "2024-06-18"
slug: "pwncollege-rop-aslr-and-cfi-mitigations"
category: "Pwn"
series: "pwncollege"
seriesOrder: 7
difficulty: "Advanced"
tags: ["pwncollege", "pwn", "rop", "mitigations", "x86-64", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **pwn.college — Code Reuse Concepts, ASLR Entropy & Control-Flow Integrity**, focusing on **Code-reuse defense via PIE, ASLR, Full RELRO, and hardware shadow stacks** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## 1. Core Concept & Architecture

How Address Space Layout Randomization (ASLR), PIE, Intel CET Shadow Stacks, and Clang CFI defend binaries against return-oriented control-flow hijacking.

### Why This Matters in Practice
Even with NX enabled, corrupted return addresses or function pointers can redirect execution to existing instruction sequences unless control flow is verified.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Code-reuse defense via PIE, ASLR, Full RELRO, and hardware shadow stacks |
| **Difficulty** | Advanced |
| **Key Tags** | `#pwncollege` · `#pwn` · `#rop` · `#mitigations` · `#x86-64` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```bash
# Verify kernel ASLR setting (2 = full randomization) and CET support
cat /proc/sys/kernel/randomize_va_space
# Compile with PIE + Intel CET control-flow protection
gcc -fPIE -pie -fcf-protection=full -Wl,-z,relro,-z,now -o hardened app.c
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Keep kernel ASLR set to 2 and compile all executables as Position-Independent Executables (-fPIE -pie).
- **Check:** Enable Full RELRO (-z,relro,-z,now) to make the GOT read-only after startup.
- **Check:** Adopt -fcf-protection=full and Clang CFI for high-exposure C/C++ daemons.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)
