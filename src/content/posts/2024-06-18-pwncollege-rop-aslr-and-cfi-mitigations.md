---
title: "pwn.college — Code Reuse Concepts, ASLR Entropy & Control-Flow Integrity"
description: "How Address Space Layout Randomization (ASLR), PIE, Intel CET Shadow Stacks, and Clang CFI defend binaries against return-oriented control-flow hijacking."
pubDate: "2024-08-15"
slug: "pwncollege-rop-aslr-and-cfi-mitigations"
category: "Pwn"
series: "pwncollege"
seriesOrder: 4
difficulty: "Advanced"
tags: ["pwncollege", "pwn", "rop", "mitigations", "x86-64", "sql-injection"]
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! ✨ Once `NX` (Non-Executable Stack/Heap) closed the era of jumping directly into injected shellcode, exploitation pivoted to **code reuse**: chaining existing instruction sequences (`ret` or indirect `jmp`/`call` gadgets) already mapped inside `.text` and `libc`. In this advanced **pwn.college** deep dive, we break down how **PIE + ASLR**, **Full RELRO**, and modern **Control-Flow Integrity (CFI)** defend each layer of the control-flow surface.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

## Why NX Alone Does Not Stop Control-Flow Hijacking

Setting the `PT_GNU_STACK` program header to `RW` (no `X` permission) ensures the CPU raises a `#PF` page fault if `RIP` ever lands on stack or heap data. However, in Return-Oriented Programming (**ROP**), no new machine code is executed on the stack. Instead, corrupted return addresses point to existing executable snippets ending in `ret` (such as `pop rdi; ret`), allowing the CPU's own `ret` instruction to walk a crafted stack of pointers.

Stopping code reuse requires defeating three assumptions an attacker relies on:
1. **Known gadget addresses** (defeated by **PIE + ASLR**)
2. **Writable Global Offset Table slots** (defeated by **Full RELRO**)
3. **Unchecked indirect control transfers** (defeated by **Shadow Stacks & Forward-Edge CFI**)

## ASLR Entropy & Position-Independent Executables (PIE)

Linux kernel ASLR (`kernel.randomize_va_space = 2`) randomizes the base virtual addresses of the stack, heap, `mmap` regions, and shared libraries (`libc.so.6`). Yet if the main executable itself is compiled *without* `-fPIE -pie` (`ET_EXEC`), its `.text` segment stays pinned at a static base like `0x400000`—giving code-reuse chains fixed gadgets and fixed `.plt`/`.got` addresses even with `randomize_va_space = 2`.

Comparing `/proc/self/maps` and ELF headers shows why `-fPIE -pie` (`ET_DYN`) is mandatory:

```bash
# 1. Confirm full kernel ASLR (0 = off, 1 = stack/mmap, 2 = full including brk/heap)
cat /proc/sys/kernel/randomize_va_space
# 2

# 2. Verify ELF type (DYN = PIE enabled, EXEC = fixed base address) and GNU_RELRO/BIND_NOW
readelf -h ./service | grep Type
#   Type:                              DYN (Position-Independent Executable file)
readelf -d ./service | grep -E 'BIND_NOW|FLAGS'
#  0x000000000000001e (FLAGS)              BIND_NOW
```

On standard 47-bit user-space x86-64 Linux, `mmap` / PIE randomization provides roughly 28 bits of entropy across page-aligned (`4 KiB`) boundaries. Notice the engineering nuance: **bits `[11:0]` (the page offset) are never randomized**, so a 1- or 2-byte partial overwrite can still pivot within the same 4 KiB page or nibble-guess a nearby offset if no info-leak exists—which is why memory-disclosure bugs must be treated as critical ASLR bypasses.

## Eliminating Writable GOT Targets with Full RELRO

Under **Partial RELRO** (`-Wl,-z,relro`), the `.got.plt` table remains writable at runtime so the dynamic linker (`ld-linux-x86-64.so.2`) can perform lazy symbol resolution on first call. If a program suffers a write-what-where primitive, overwriting a `.got.plt` slot (e.g., `puts@GOT`) hijacks control flow on the very next `puts()` call.

Compiling with **Full RELRO** (`-Wl,-z,relro,-z,now`) sets `DT_BIND_NOW`, instructing `ld.so` to resolve all external symbols during startup and then mark the entire `.got` and `.got.plt` region read-only (`PROT_READ`) before `main()` begins.

## Backward-Edge & Forward-Edge CFI

Even with PIE, ASLR, and Full RELRO, an information leak reveals base addresses. **Control-Flow Integrity (CFI)** closes that remaining gap by enforcing valid targets on every dynamic branch:

- **Backward-Edge (`ret`) — Intel CET Shadow Stack (`SHSTK`) / ARM64 `PAC`:** Intel CET maintains a second, hardware-isolated **Shadow Stack** (writable only by `call`/`ret`, never by ordinary `mov` stores). On every `ret`, the CPU compares the return address popped from the normal stack against the shadow stack; any mismatch triggers a `#CP` Control Protection fault.
- **Forward-Edge (indirect `call`/`jmp`) — Intel `IBT` & Clang CFI:** Intel Indirect Branch Tracking (`IBT`) requires every valid indirect target to begin with an `endbr64` landing pad (coarse-grained). **Clang CFI** (`-fsanitize=cfi`) goes much further at the compiler level, embedding type-metadata checks so an indirect call through a function pointer or C++ vtable can only target functions matching the exact expected static signature.

Inspecting a binary compiled with `-fcf-protection=full` shows both the `endbr64` landing pads and the GNU property notes indicating `IBT` and `SHSTK` support:

```bash
gcc -O2 -fPIE -pie -fcf-protection=full -Wl,-z,relro,-z,now -o hardened_daemon daemon.c
readelf -n ./hardened_daemon | grep -A 2 "Properties:"
#   Properties: x86 feature: IBT, SHSTK

objdump -d -M intel ./hardened_daemon | grep -A 4 "<dispatch_handler>:"
# 00000000000012a0 <dispatch_handler>:
#     12a0: f3 0f 1e fa           endbr64
#     12a4: 55                    push   rbp
```

For fine-grained forward-edge enforcement in C/C++, Clang CFI requires Link-Time Optimization (`-flto`) and hidden symbol visibility so the compiler knows the closed set of valid callees:

```c
// Compile: clang -O2 -flto -fsanitize=cfi -fvisibility=hidden -fno-sanitize-trap=cfi -fPIE -pie cfi_demo.c
#include <stdio.h>
typedef void (*handler_fn)(const char *);

static void safe_log(const char *msg) { puts(msg); }
static void wrong_sig(int code) { printf("%d\n", code); }

int main(void) {
    // Even if a memory bug swaps this pointer to wrong_sig, Clang CFI aborts before calling it
    handler_fn fn = (handler_fn)(void *)wrong_sig;
    fn("hello");
    return 0;
}
// Runtime output with -fno-sanitize-trap=cfi:
// cfi_demo.c:10:5: runtime error: control flow integrity check for type 'void (const char *)' failed during indirect function call
```

## CI Hardening Verification Gate

Never rely on manual `Makefile` inspection to verify mitigations across releases. Enforce an automated ELF gate in CI:

```bash
# Fail the build if any release ELF lacks PIE, Full RELRO, NX, Canary, or CET notes
hardening-check --nocfprotection=0 ./build/hardened_daemon || exit 1
```

Pairing memory-safe design with **PIE + ASLR**, **Full RELRO**, **Intel CET Shadow Stacks**, and **Clang CFI** turns isolated memory corruption from a reliable code-reuse exploit into a deterministic crash.

Until next time — **Otsumachi!! 💙☄️✨**

![Suihi](/assets/images/advice/suihi.gif)
