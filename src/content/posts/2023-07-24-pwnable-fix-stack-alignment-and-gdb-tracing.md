---
title: "pwnable.kr — fix: Single-Byte Instruction Impact & GDB Stepping"
description: "Tracing register state instruction-by-instruction in GDB/pwndbg — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-08-17"
slug: "pwnable-fix-stack-alignment-and-gdb-tracing"
category: "Reverse Engineering"
series: "pwnable"
seriesOrder: 10
difficulty: "Intermediate"
tags: ["pwnable", "reverse-engineering", "gdb", "x86-64"]
officialUrl: "https://pwnable.kr/"
featured: false
comments: true
readingTime: 4
---

Konmachi — **SuiiKawaii** here! 👋✨ Today we are looking at **pwnable.kr — fix**, a compact reverse-engineering puzzle that highlights a foundational truth about x86 and x86-64 machine code: changing a **single byte** in an instruction stream can completely alter stack pointer (`ESP`/`RSP`) progression, instruction boundaries, and CPU fault behavior. Let's walk through how to trace every register state change step-by-step in GDB!

![Suisei Intro](/assets/images/advice/book.gif)

---

## Variable-Length Instruction Sensitivity

Unlike fixed-width RISC architectures (such as AArch64 where every instruction is 4 bytes), x86 and x86-64 use variable-length instruction encoding ranging from 1 to 15 bytes. A single-byte edit inside a code buffer can produce three very different outcomes:

1. **Direct 1-byte opcode substitution:** Changing `0x50` (`push eax`) to `0x58` (`pop eax`), `0x90` (`nop`), or `0xc9` (`leave`) flips stack movement direction or collapses a frame without altering surrounding instruction offsets.
2. **ModR/M or SIB register remapping:** Flipping bits inside a ModR/M byte (`[mod:2 | reg:3 | rm:3]`) redirects an operand from `eax` to `esp`, turning a harmless arithmetic operation into stack corruption.
3. **Instruction length shift (desynchronization):** Replacing a 1-byte opcode with a 2-byte prefix (`0x66`, `0x48`, `0xeb`) causes the decoder to swallow the next byte as an immediate or displacement, cascading through every subsequent instruction.

Consider a minimal C lab harness simulating a single-byte mutation inside an isolated instruction stub:

```c
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/mman.h>

// Simple x86-64 stub: push rbp; mov rbp, rsp; mov eax, 42; pop rbp; ret
static const uint8_t STUB[] = {
    0x55,                   // push rbp
    0x48, 0x89, 0xe5,       // mov rbp, rsp
    0xb8, 0x2a, 0x00, 0x00, 0x00, // mov eax, 42
    0x5d,                   // pop rbp
    0xc3                    // ret
};

int main(void) {
    uint8_t *page = mmap(NULL, 4096, PROT_READ | PROT_WRITE | PROT_EXEC,
                         MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    memcpy(page, STUB, sizeof(STUB));
    int (*fn)(void) = (int (*)(void))page;
    printf("result=%d\n", fn());
    return 0;
}
```

If byte `0` (`0x55`, `push rbp`) were mutated to `0x90` (`nop`), `pop rbp` at the end would pop the **caller's return address** into `RBP` and `ret` would pop whatever sat above it—misaligning `RSP` by 8 bytes and jumping to the wrong address.

---

## Tracing Register State Instruction-by-Instruction in GDB

When a compact stub crashes with `SIGSEGV`, guessing from C source is slow. Instead, attach GDB (or `pwndbg`/`gef`), enable Intel syntax, and auto-display the instruction stream and stack top on every single step (`si`):

```text
(gdb) set disassembly-flavor intel
(gdb) break *fn
(gdb) display/4i $pc
(gdb) display/4gx $rsp
(gdb) run
Breakpoint 1, 0x00007ffff7ff9000 in ?? ()
1: x/4i $pc
=> 0x7ffff7ff9000:      push   rbp
   0x7ffff7ff9001:      mov    rbp,rsp
   0x7ffff7ff9004:      mov    eax,0x2a
   0x7ffff7ff9009:      pop    rbp
2: x/4gx $rsp
0x7fffffffdc88: 0x0000555555555210      0x00007fffffffdd80
                ^-- return address (note RSP ends in 0x8 on function entry!)
```

Look closely at `RSP = 0x7fffffffdc88` upon entering `fn`: under the System V AMD64 ABI, `RSP` is always `16n + 8` immediately after `call`, because `call` pushed an 8-byte return address onto a 16-byte aligned stack. Executing `push rbp` brings `RSP` to `0x7fffffffdc80` (`RSP % 16 == 0`), restoring 16-byte alignment before any nested calls.

---

## Catching Stack Alignment & `SIGSEGV` Faults

On x86-64, even when a single-byte shift does not corrupt the return address, an odd number of `push` or `pop` instructions leaves `RSP` misaligned by 8 bytes (`RSP % 16 == 8`). The first SSE instruction that expects 16-byte alignment—such as `movaps` inside `printf` or `glibc`—will immediately trigger a General Protection Fault (`SIGSEGV` with `si_code = 128` / `SI_KERNEL`, showing `$rsp` ending in `8` instead of `0`):

```text
(gdb) c
Program received signal SIGSEGV, Segmentation fault.
0x00007ffff7c8c4a1 in __vfprintf_internal () from /lib/x86_64-linux-gnu/libc.so.6
(gdb) x/i $pc
=> 0x7ffff7c8c4a1:      movaps XMMWORD PTR [rsp+0x50],xmm0
(gdb) p/x $rsp
$1 = 0x7fffffffd7c8
(gdb) p $_siginfo._sifields._sigfault.si_addr
$2 = (void *) 0x0
```

Notice `$2 = 0x0`! When `movaps` faults due to unaligned memory rather than an invalid pointer, `si_addr` is often `0x0` (from `#GP`), which confuses analysts who only check for `NULL` pointer dereferences. Checking `$rsp & 0xf` immediately reveals the missing 8-byte alignment!

---

## Defensive Takeaways: Immutable Code Pages & Hardware Protections

In production systems, single-byte runtime code mutations should never be possible in the first place:

```bash
# Verify the ELF has no RWX (W+E) PT_LOAD segments
readelf -l ./app | awk '/LOAD/{print $0; getline; print $0}'
# Ensure .text is strictly R E (Read + Execute) and .data/.bss are RW (never X)
```

- **Enforce strict W^X (`NX`):** Never allocate `PROT_READ | PROT_WRITE | PROT_EXEC` pages together; if a JIT compiler must generate code, write to `RW` memory first and transition to `RX` via `mprotect()` before execution.
- **Separate data from instructions:** Never execute user-writable stack or `.bss` buffers (`ulimit -s` and `PT_GNU_STACK RW` protect stack boundaries, while Control-Flow Integrity / Intel CET Shadow Stack guards return addresses).
- **Use deterministic GDB watchpoints:** When diagnosing unexpected register mutations in reverse engineering, pair `si` with `watch *(long*)($rsp)` to pause the instant any instruction modifies the saved return slot.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
