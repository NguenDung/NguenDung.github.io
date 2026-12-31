---
title: "pwn.college — x86-64 Calling Conventions, Stack Frames & Syscall ABI"
description: "Mastering System V AMD64 argument registers (`rdi`, `rsi`, `rdx`, `rcx`, `r8`, `r9`), 16-byte stack alignment, and Linux syscall register mapping."
pubDate: "2024-11-01"
slug: "pwncollege-assembly-crash-course-calling-conventions"
category: "Reverse Engineering"
series: "pwncollege"
seriesOrder: 14
difficulty: "Beginner"
tags: ["pwncollege","x86-64","reverse-engineering","elf-internals","gdb"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **pwn.college — x86-64 Calling Conventions, Stack Frames & Syscall ABI**, focusing on **System V AMD64 ABI, callee-saved registers, and 16-byte `rsp` alignment rules** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Overview & Security Context

Mastering System V AMD64 argument registers (`rdi`, `rsi`, `rdx`, `rcx`, `r8`, `r9`), 16-byte stack alignment, and Linux syscall register mapping.

### Root Cause & Core Principle
Misaligned stack pointers (`movaps` SSE faults) and clobbered callee-saved registers (`rbx`, `rbp`, `r12–r15`) break both hand-written assembly and ROP chains.

| Field | Detail |
|---|---|
| **Core Focus** | System V AMD64 ABI, callee-saved registers, and 16-byte `rsp` alignment rules |
| **Difficulty** | Beginner |
| **Category** | Reverse Engineering |
| **Tags** | `#pwncollege` · `#x86-64` · `#reverse-engineering` · `#elf-internals` · `#gdb` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```asm
; Linux x86-64 System V ABI: args in rdi, rsi, rdx, rcx, r8, r9; return in rax
; Syscall ABI: rax=syscall_nr, args in rdi, rsi, rdx, r10, r8, r9
mov rax, 60        ; sys_exit
xor rdi, rdi       ; status = 0
syscall
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Verify 16-byte stack alignment before calling glibc functions that execute aligned SSE instructions.
- **Action:** Distinguish `rcx` (function call arg 4) from `r10` (Linux syscall arg 4).
- **Action:** Practice inspecting stack frames in GDB with `info registers`, `bt`, and `x/16gx $rsp`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
