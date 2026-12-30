---
title: "CTF Field Lab — x86-64 Calling Convention & Stack Frame Anatomy"
description: "Clear reference for System V AMD64 ABI registers (RDI, RSI, RDX, RCX, R8, R9), prologue/epilogue stack frames, and 16-byte RSP alignment."
pubDate: "2026-02-10"
slug: "ctf-lab-x86-64-calling-convention-and-stack"
category: "Reverse Engineering"
series: "ctf-labs"
seriesOrder: 6
difficulty: "Beginner"
tags: ["ctf-labs", "reverse-engineering", "pwn", "gdb", "elf-internals", "x86-64"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 4
---

# CTF Field Lab — x86-64 Calling Convention & Stack Frame Anatomy

Halloo **SuiiKawaii** dessu!! Switching from 32-bit (`Narnia`) to 64-bit (`picoCTF`)? Here is the exact **System V AMD64 register & stack cheat sheet**!

![Suisei](/assets/images/markdown/suii.gif)

## Task

Map function arguments, return values, and stack frame layout when reading x86-64 disassembly.

---

## A little bit of Theory

- **First 6 integer/pointer arguments:** `RDI`, `RSI`, `RDX`, `RCX`, `R8`, `R9` (7th+ go on the stack).
- **Return value:** `RAX`.
- **Stack frame:** `push rbp; mov rbp, rsp; sub rsp, N` allocates local variables below `RBP`, while `[rbp + 8]` holds the saved return address `RIP`.
- **16-byte alignment:** Modern glibc SSE instructions (`movaps`) require `RSP % 16 == 0` on function entry!

---

## Solution

```text
High Addresses
+-----------------------------+
| Saved Return Address (RIP)  |  <- [rbp + 8]
+-----------------------------+
| Saved Base Pointer (RBP)    |  <- [rbp + 0]
+-----------------------------+
| Local Buffer / Variables    |  <- [rbp - 0x20]
+-----------------------------+
Low Addresses (RSP grows down)
```

---

## Troubleshooting & Defense

- Memorize the 6-register order with the classic mnemonic: **"Diane's Silk Dress Costs $89"** (`RDI, RSI, RDX, RCX, R8, R9`)!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
