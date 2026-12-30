---
title: "pwn.college — x86-64 Assembly Crash Course: Registers, Flags & System V ABI"
description: "Clear field guide to 64-bit general-purpose registers, System V AMD64 calling conventions (RDI, RSI, RDX, RCX, R8, R9), stack alignment, and Linux syscalls."
pubDate: "2024-03-26"
slug: "pwncollege-x86-64-assembly-registers-and-abi"
category: "Reverse Engineering"
series: "pwncollege"
seriesOrder: 2
difficulty: "Beginner"
tags: ["pwncollege", "x86-64", "reverse-engineering", "elf-internals", "pwn", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **pwn.college — x86-64 Assembly Crash Course: Registers, Flags & System V ABI**, focusing on **x86-64 register widths, 16-byte stack alignment, and Linux syscall numbers** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/suisei/chibi.gif)

---

## 1. Core Concept & Architecture

Clear field guide to 64-bit general-purpose registers, System V AMD64 calling conventions (RDI, RSI, RDX, RCX, R8, R9), stack alignment, and Linux syscalls.

### Why This Matters in Practice
Reading compiler output or debugging crashes requires knowing exactly where function arguments, return values, and saved frame pointers live.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | x86-64 register widths, 16-byte stack alignment, and Linux syscall numbers |
| **Difficulty** | Beginner |
| **Key Tags** | `#pwncollege` · `#x86-64` · `#reverse-engineering` · `#elf-internals` · `#pwn` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```nasm
; System V AMD64 function call: write(1, msg, len)
mov rax, 1          ; syscall number: sys_write
mov rdi, 1          ; arg1: fd = stdout
lea rsi, [rel msg]  ; arg2: buffer pointer
mov rdx, 14         ; arg3: byte count
syscall
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Check RSP 16-byte alignment before any call instruction using SSE/XMM instructions.
- **Check:** Track caller-saved (RAX, RCX, RDX, RSI, RDI, R8-R11) vs callee-saved registers (RBX, RBP, R12-R15).
- **Check:** Use objdump -d -M intel to compare C source with compiled instructions.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
