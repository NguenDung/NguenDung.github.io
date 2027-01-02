---
title: "pwn.college — x86-64 Calling Conventions, Stack Frames & Syscall ABI"
description: "Mastering System V AMD64 argument registers (`rdi`, `rsi`, `rdx`, `rcx`, `r8`, `r9`), 16-byte stack alignment, and Linux syscall register mapping."
pubDate: "2025-01-20"
slug: "pwncollege-assembly-crash-course-calling-conventions"
category: "Reverse Engineering"
series: "pwncollege"
seriesOrder: 7
difficulty: "Beginner"
tags: ["pwncollege","x86-64","reverse-engineering","elf-internals","gdb"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! ✨ When you first step into **pwn.college**'s assembly crash course and binary reverse engineering modules, knowing individual x86-64 instructions isn't enough — you need to understand the **contract** between caller, callee, and the Linux kernel. Once the System V AMD64 ABI and syscall register layout click, disassembly stops looking like noise and starts reading like structured C.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

## Why ABI Literacy Matters in Reverse Engineering

An **Application Binary Interface (ABI)** defines how compiled functions pass arguments, return values, preserve CPU registers, and align the stack. On 64-bit Linux, user-space binaries follow the **System V AMD64 ABI**, while kernel transitions follow the **Linux x86-64 Syscall ABI**. Confusing the two — especially around the 4th argument register or 16-byte stack alignment — is the number-one reason beginner shellcode and ROP chains segfault inside `printf` or `system`.

## System V AMD64 Function Calling Convention

When a user-space function calls `foo(a, b, c, d, e, f, g)`:
- **First 6 integer/pointer arguments:** passed left-to-right in `rdi`, `rsi`, `rdx`, `rcx`, `r8`, `r9`.
- **7th+ arguments:** pushed onto the stack in right-to-left order before `call`.
- **Return value:** placed in `rax` (and `rdx` for 128-bit returns).
- **Caller-saved (volatile) registers:** `rax`, `rcx`, `rdx`, `rsi`, `rdi`, `r8–r11`. A callee may freely overwrite these.
- **Callee-saved (non-volatile) registers:** `rbx`, `rbp`, `rsp`, `r12–r15`. If a function uses them, it must `push` them in its prologue and `pop` them before `ret`.

Here is how a compliant assembly function preserves `rbx`, allocates local stack space, and invokes `helper(0x10, 0x20)`:

```nasm
; System V AMD64 compliant function skeleton (Intel syntax)
section .text
global compute_sum
extern helper

compute_sum:
    push rbp                ; save caller frame pointer (rsp now 16-byte aligned!)
    mov  rbp, rsp
    push rbx                ; save callee-saved rbx (rsp % 16 == 8)
    sub  rsp, 8             ; pad 8 bytes so rsp % 16 == 0 before 'call'

    mov  rbx, rdi           ; preserve arg1 across the upcoming call
    mov  rdi, 0x10          ; arg1 -> rdi
    mov  rsi, 0x20          ; arg2 -> rsi
    call helper             ; pushes 8-byte return addr; helper sees rsp % 16 == 8

    add  rax, rbx           ; combine helper return value with saved rbx
    add  rsp, 8
    pop  rbx
    pop  rbp
    ret
```

## Stack Frame Anatomy & 16-Byte Alignment

The System V AMD64 ABI guarantees that **immediately before** a `call` instruction executes, `rsp` is a multiple of 16 (`rsp % 16 == 0`). Executing `call` pushes an 8-byte return address onto the stack, so at the very first instruction of the callee, `rsp % 16 == 8`. Pushing `rbp` (another 8 bytes) restores `rsp % 16 == 0`.

Why does glibc care so much about this? Modern `libc` functions (`printf`, `system`, `scanf`, `memcpy`) use SSE/XMM instructions like `movaps` (`Move Aligned Packed Single-Precision`), which trigger a General Protection Fault (`SIGSEGV` in Linux) if the target stack address isn't 16-byte aligned! If a hand-crafted ROP chain jumps straight into `system()` with `rsp % 16 == 0` instead of `8`, adding a single `ret` gadget shifts `rsp` by 8 bytes and resolves the crash.

## User-Space Calls vs. Linux Syscall ABI

Entering the Linux kernel via `syscall` uses almost the same register order — with **one critical difference**: the `syscall` instruction itself overwrites `rcx` (saving user `rip`) and `r11` (saving `rflags`). Therefore, the **4th argument moves from `rcx` to `r10`**:

| Slot | System V Function Call | Linux `syscall` ABI |
|---|---|---|
| Syscall # | — | `rax` |
| Arg 1–3 | `rdi`, `rsi`, `rdx` | `rdi`, `rsi`, `rdx` |
| Arg 4 | `rcx` | **`r10`** |
| Arg 5–6 | `r8`, `r9` | `r8`, `r9` |

```nasm
; Linux x86-64 Syscall ABI: write(1, msg, 11) then exit(0)
section .rodata
    msg db "Hello ABI!", 0x0a

section .text
global _start
_start:
    mov rax, 1              ; __NR_write (1)
    mov rdi, 1              ; fd = stdout
    lea rsi, [rel msg]      ; buf
    mov rdx, 11             ; count
    syscall                 ; clobbers rcx and r11; returns bytes written in rax

    mov rax, 60             ; __NR_exit (60)
    xor rdi, rdi            ; status = 0
    syscall
```

## Inspecting Real Frames in GDB & objdump

Never guess stack offsets — verify them directly in `objdump` and `gdb`:

```bash
# Disassemble in Intel syntax to inspect prologue and alignment padding
gcc -O0 -fno-omit-frame-pointer -o demo demo.c
objdump -d -M intel --no-show-raw-insn demo | sed -n '/<main>:/,/^$/p'
```

Inside GDB (`gdb -q ./demo`), inspect argument registers and verify `rsp` alignment right at a `call` site:

```text
(gdb) break *main+29
(gdb) run
(gdb) info registers rdi rsi rdx rcx rsp rbp rax
rdi            0x1                 1
rsi            0x7fffffffe1c8      140737488347592
rsp            0x7fffffffe0b0      0x7fffffffe0b0   <-- ends in 0: 16-byte aligned!
rbp            0x7fffffffe0d0      0x7fffffffe0d0
(gdb) x/6gx $rsp
0x7fffffffe0b0: 0x0000000000000000  0x00007fffffffe1c8
0x7fffffffe0c0: 0x0000000100000000  0x0000555555555169
(gdb) bt
#0  0x0000555555555186 in main ()
```

Notice `rsp` ends in `0x...0` right before `call`, confirming `rsp % 16 == 0`. Building the habit of checking `$rsp & 0xf` and distinguishing `rcx` from `r10` will save you hours across every reverse engineering and binary exploitation challenge ahead.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
