---
title: "pwn.college — Assembly Crash Course: Stack Prologue, Epilogue & Syscall ABI"
description: "Mapping RAX/RDI/RSI/RDX/R10/R8/R9 across Linux x86-64 kernel syscalls — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-07-12"
slug: "pwncollege-asm-stack-frames-and-linux-syscalls"
category: "Pwn"
series: "pwncollege"
seriesOrder: 12
difficulty: "Beginner"
tags: ["pwncollege", "pwn", "x86-64", "elf-internals"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In this **pwn.college** Assembly Crash Course walkthrough, we're zooming in on two foundational pieces of Linux x86-64 internals: how functions build and tear down stack frames, and how user space hands arguments to the kernel via the `syscall` ABI. Mastering both turns confusing disassembly into predictable, verifiable execution flow.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Stack Frame Anatomy: Prologue and Epilogue

Every non-leaf C function on x86-64 typically opens with a **prologue** and closes with an **epilogue**. Understanding these six instructions is essential because memory corruption bugs almost always target the values saved right at the frame boundary:

1. `call target` pushes the **return address** (the instruction immediately after `call`) onto the stack and decrements `RSP` by `8`.
2. `push rbp` saves the caller's base pointer (`RSP -= 8`).
3. `mov rbp, rsp` anchors the new frame base at `RBP`.
4. `sub rsp, 0x20` carves out space for local variables and keeps `RSP` aligned to a **16-byte boundary** before any nested `call`.
5. `leave` reverses step 2 and 3 in a single opcode: `mov rsp, rbp` followed by `pop rbp`.
6. `ret` pops the saved return address into `RIP` and resumes the caller.

Here is a clean, self-contained NASM example demonstrating both a standard stack frame and direct Linux syscalls:

```nasm
; hello_frame.asm — x86-64 Intel syntax stack frame & syscall demo
global _start

section .rodata
    msg db "ABI check OK", 10
    msg_len equ $ - msg

section .text
write_banner:
    push rbp                ; save caller frame pointer
    mov  rbp, rsp           ; establish current frame base
    sub  rsp, 0x10          ; reserve 16 bytes (keeps RSP 16-byte aligned)

    mov  qword [rbp-8], rdi ; store argument length in local slot
    mov  rax, 1             ; SYS_write
    mov  rdi, 1             ; fd = stdout
    lea  rsi, [rel msg]     ; buf = RIP-relative address of msg
    mov  rdx, [rbp-8]       ; count = saved length
    syscall

    leave                   ; mov rsp, rbp ; pop rbp
    ret                     ; pop rip

_start:
    mov  rdi, msg_len       ; 1st function arg in RDI (System V ABI)
    call write_banner

    mov  rax, 60            ; SYS_exit
    xor  rdi, rdi           ; status = 0
    syscall
```

---

## Function Calls vs. Linux x86-64 Syscall ABI

A classic beginner trip-up in `pwn.college` is mixing up the **System V AMD64 function-call ABI** with the **Linux x86-64 syscall ABI**. They share the first three argument registers, then diverge sharply at argument four:

| Role | System V Function Call | Linux `syscall` ABI |
|---|---|---|
| Selector / Return | `RAX` (return value) | `RAX` (syscall number in, result out) |
| Argument 1 | `RDI` | `RDI` |
| Argument 2 | `RSI` | `RSI` |
| Argument 3 | `RDX` | `RDX` |
| **Argument 4** | **`RCX`** | **`R10`** |
| Argument 5 | `R8` | `R8` |
| Argument 6 | `R9` | `R9` |
| Clobbered by transition | Caller-saved regs | **`RCX` (saved RIP) & `R11` (saved RFLAGS)** |

Why does the kernel use `R10` instead of `RCX`? Because the x86-64 `syscall` instruction itself overwrites `RCX` with the user-space return address (`RIP`) and `R11` with `RFLAGS` before entering ring 0. Passing argument 4 in `RCX` would destroy it on entry.

---

## Tracing a Minimal Assembly Binary in GDB

Let's assemble, link, and inspect both the runtime syscalls and the live stack frame layout:

```bash
# Assemble and link a static ELF64 binary with debug symbols
nasm -f elf64 -g -F dwarf hello_frame.asm -o hello_frame.o
ld hello_frame.o -o hello_frame

# Verify exact kernel syscalls and return codes with strace
strace -e trace=write,exit ./hello_frame
```

Output from `strace`:

```text
write(1, "ABI check OK\n", 13)          = 13
exit(0)                                 = ?
+++ exited with 0 +++
```

Now inspect the stack frame right inside `write_banner` using `gdb` to watch `[rbp]`, `[rbp+8]`, and `[rbp-8]` in memory:

```text
(gdb) break write_banner
(gdb) run
(gdb) stepi 3                 # execute push rbp; mov rbp, rsp; sub rsp, 0x10
(gdb) x/4gx $rsp
0x7fffffffe0e0: 0x0000000000000000  0x0000000000000000   # [rbp-16], [rbp-8]
0x7fffffffe0f0: 0x0000000000000000  0x0000000000401031   # saved RBP, saved RIP
```

Notice how `0x0000000000401031` sits immediately above the saved `RBP` slot at `[rbp+8]`. Any stack overflow that writes upward toward higher addresses hits local slots first, then saved `RBP`, and finally saved `RIP`.

---

## Common ABI Pitfalls in Lab Exercises

- **Forgetting 16-byte stack alignment:** SSE/AVX instructions like `movaps` inside `glibc` (`printf`, `system`) segfault if `RSP % 16 != 0` at the callee's entry. Since `call` pushes an 8-byte return address, `RSP` on function entry ends in `...8`; subtracting `8` or `0x18` (or pushing `rbp` then subtracting `0x10`) restores `16`-byte alignment before the next `call`.
- **Ignoring negative `errno` returns:** Linux syscalls don't set `errno` directly; on failure, `RAX` returns `-ERRNO` (between `-4095` and `-1`), which `libc` wrappers translate into `-1` plus thread-local `errno`.
- **Omitting `rel` addressing:** Using absolute addresses breaks position-independent code (`PIE`); always reference `.rodata` or `.data` via `[rel symbol]` (`RIP`-relative addressing).

---

## Practical Assembly Hygiene Checklist

- **Enforce stack protections in C builds:** Compile with `-fstack-protector-strong`, `-fPIE -pie`, and `-Wl,-z,relro,-z,now` so stack canaries sit between local buffers and saved `RBP`/`RIP`.
- **Audit ABI boundaries:** Use `strace` and `objdump -d -M intel` to verify syscall register arguments (`R10` for arg 4) and 16-byte stack alignment across hand-written stubs.
- **Check security mitigations:** Run `checksec --file=./target_bin` before debugging so you know whether PIE, NX, and canaries are active in the binary under test.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)
