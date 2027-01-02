---
title: "picoCTF — ARMssembly 0–2: Reading AArch64 Registers, Branches & Loops"
description: "Translating 64-bit ARM assembly (x0-x7, w0-w7, cmp, b.gt, ldr/str, add) into clean C pseudocode to trace arithmetic puzzles confidently."
pubDate: "2023-05-23"
slug: "picoctf-2021-armssembly-basics"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 36
difficulty: "Intermediate"
tags: ["picoctf", "reverse-engineering", "elf-internals", "ctf", "automation"]
featured: false
comments: true
readingTime: 6
---

Opening your first `.S` file from picoCTF's **ARMssembly** series after years of `x86_64` disassembly feels slightly disorienting—not because AArch64 is harder, but because it refuses to hide data movement inside arithmetic instructions. You cannot `add eax, [rbp-4]` on ARM64; every value has to be explicitly pulled from stack memory into a general-purpose register, transformed, and stored back. Once that load-store discipline clicks, fixed-width 32-bit instructions actually read cleaner than variable-length x86.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Why ARMssembly Still Trips Up x86 Reversers

The **ARMssembly** challenges (`ARMssembly 0`, `1`, and `2`) hand you unoptimized GCC AArch64 assembly (`.S`) and ask for the 32-bit return value of `func` given concrete command-line arguments, formatted in lowercase hex as `picoCTF{xxxxxxxx}`. No binary runs out of the box on an `x86_64` laptop unless you assemble it for ARM64 or trace it by hand.

Three architectural habits cause almost every misread when converting `.S` files back into C:
1. Ignoring the difference between **32-bit `wN` writes** (which zero bits `[63:32]` of `xN`) and 64-bit `xN` operations.
2. Mixing up **signed** (`b.lt`, `b.le`, `b.gt`, `b.ge`) and **unsigned** (`b.lo`, `b.ls`, `b.hi`, `b.hs`) branch suffixes after `cmp`.
3. Forgetting that 32-bit `w`-register arithmetic silently wraps modulo $2^{32}$ on billion-iteration loops.

---

## Inside the AArch64 Register & Stack Model

Under **AAPCS64** (the ARM 64-bit Procedure Call Standard), integer arguments enter in `x0`–`x7` (or `w0`–`w7` for 32-bit types) and return values exit in `x0`/`w0`. Unlike x86 `call`, `bl` (Branch with Link) does not push the return address onto the stack; it writes `PC + 4` directly into the link register `x30` (`lr`). Leaf functions that call no subroutines can therefore skip saving `x30` completely and just allocate raw stack space for locals:

```text
  64-bit Register Aliasing                 Leaf Stack Frame (sub sp, sp, #16)
  +-------------------+-------------------+  High Addr -> +-------------------+ <- old sp (16B aligned)
  |  upper 32 bits    |    w0 (bits 31:0) |               |   arg1 (4 bytes)  | <- [sp, #12]
  +-------------------+-------------------+               |   arg2 (4 bytes)  | <- [sp, #8]
  |<------------- x0 (64 bits) ---------->|               |   unused padding  | <- [sp, #0..7]
  Note: `mov w0, #1` zeroes bits [63:32]!  Low Addr  -> +-------------------+ <- current sp
```

Non-leaf functions—like `main` calling `atoi` and `func`—must preserve `x29` (frame pointer) and `x30` (`lr`) before issuing another `bl`, typically with `stp x29, x30, [sp, #-32]!` (pre-indexed writeback) and restore them with `ldp x29, x30, [sp], #32` (post-indexed) right before `ret`.

Here is the unoptimized comparison pattern typical of **ARMssembly 0**:

```asm
func0:
    sub     sp, sp, #16          // Reserve 16-byte aligned frame
    str     w0, [sp, 12]         // arg1 -> local slot 1
    str     w1, [sp, 8]          // arg2 -> local slot 2
    ldr     w1, [sp, 12]
    ldr     w0, [sp, 8]
    cmp     w1, w0               // Flags <- w1 - w0
    bls     .L2                  // Unsigned <= : branch if !(w1 > w0)
    ldr     w0, [sp, 12]
    b       .L3
.L2:
    ldr     w0, [sp, 8]
.L3:
    add     sp, sp, #16
    ret                          // Branch to address in x30
```

Because GCC compiled at `-O0`, it bounces values between `w0`/`w1` and `[sp, #offset]` on every statement. Renaming `[sp, #12]` to `a` and `[sp, #8]` to `b` in the margin collapses those 12 instructions into `return (a <= b) ? b : a;` (unsigned max).

---

## Flag Math: Signed vs. Unsigned Branches (NZCV)

`cmp w1, w0` executes `w1 - w0`, discards the sum, and updates four condition bits in `NZCV`:
- **N** (Negative): bit 31 of the result is `1`.
- **Z** (Zero): result is `0`.
- **C** (Carry): **no borrow** occurred in unsigned subtraction—meaning `C = 1` when `w1 >= w0` unsigned! (This is the exact opposite of x86 `CF` after `cmp`.)
- **V** (Overflow): signed overflow occurred when subtracting operands of opposite sign.

That carry convention explains ARM's branch mnemonics: `b.lo` (`C == 0`, unsigned `<`), `b.ls` (`C == 0 || Z == 1`, unsigned `<=`), `b.hi` (`C == 1 && Z == 0`, unsigned `>`), and `b.hs` (`C == 1`, unsigned `>=`). By contrast, `b.lt` (`N != V`) and `b.le` (`Z == 1 || N != V`) interpret bit 31 as a sign bit.

Consider an edge case where `w1 = 0xffffffff` and `w0 = 1`. Signed `b.lt` sees `-1 < 1` and **takes the branch**; unsigned `b.lo` sees `4294967295 < 1` is false and **falls through**. One misread suffix flips the output completely when test inputs cross `0x80000000`.

---

## From ARMssembly 0 to 2: Shifts, Sign Extension & Wrapping Loops

Moving into **ARMssembly 1** and **ARMssembly 2** adds bit manipulation and bottom-tested loops:

- **Logical vs. arithmetic shifts:** `lsl w0, w1, #2` multiplies `w1` by 4 (`w1 << 2`), whereas `lsr` shifts right filling zeroes from bit 31 and `asr` copies the sign bit downward. If `w1` is negative (`0xfffffffc`), `lsr w0, w1, #1` yields `0x7ffffffe` while `asr` yields `-2`.
- **Zero-check shortcuts:** `cbz w0, .Ltarget` and `cbnz w0, .Ltarget` branch on `w0 == 0` or `w0 != 0` without touching `NZCV` flags.
- **Bottom-tested `while` loops:** GCC emits an unconditional `b .L_cond` jump past the loop body, checks `cmp w0, w1; blo .L_body` at the bottom, and increments an accumulator in a stack slot.

Reconstructing a classic **ARMssembly 2** accumulation loop gives:

```c
#include <stdint.h>

uint32_t func_loop(uint32_t limit) {
    uint32_t acc = 0;
    uint32_t i = 0;
    while (i < limit) {
        acc += 3;
        i += 1;
    }
    return acc;
}
```

Two subtle pitfalls lurk here. First, `main` often passes `argv[1]` through `atoi()`, which returns signed `int` (`int32_t`); passing a decimal value above `2147483647` triggers implementation-defined overflow in `atoi()` on some platforms, though glibc's `atoi` wraps via `(int)strtol` or `strtoul`-style casting in 32 bits depending on libc—always verify in QEMU! Second, because `acc` is manipulated with `add w0, w0, #3`, any carry past bit 31 is discarded, so large bounds like `4189623410` wrap modulo $2^{32}$.

---

## Cross-Assembling & Stepping with QEMU + gdb-multiarch

Whenever you hit unfamiliar instructions like `ubfx` (unsigned bitfield extract), `csel` (conditional select), or `madd` (multiply-add), verify your hand translation by running the actual assembly under user-mode QEMU:

```bash
# Assemble challenge.S (or pair func.S with a small test harness) and run under QEMU
aarch64-linux-gnu-gcc -static -O0 chall.S -o chall_arm64
qemu-aarch64 ./chall_arm64 4189623410

# Inspect exact opcodes and offsets if you only have a compiled ELF
aarch64-linux-gnu-objdump -d -M reg-names-std chall_arm64 | grep -A 30 "<func"

# Single-step inside gdb-multiarch when checking NZCV flags or 32-bit wraparound
qemu-aarch64 -g 1234 ./chall_arm64 4189623410 &
gdb-multiarch -q ./chall_arm64 -ex "target remote :1234" -ex "b *func" -ex "c"
```

When a loop runs four billion iterations, waiting on QEMU emulation burns several seconds of CPU; once you prove the loop invariant from the assembly, compute the closed-form modular result directly in Python:

```python
def solve_armssembly2(arg1: int) -> str:
    # Closed-form equivalent of adding 3 across `arg1` iterations in 32-bit w-register
    result = (arg1 * 3) & 0xFFFFFFFF
    return f"picoCTF{{{result:08x}}}"

print(solve_armssembly2(4189623410))
```

---

## Hardening & Auditing ARM64 Binaries in Production

Reading ARM64 assembly cleanly pays off well beyond CTFs—modern cloud workloads (AWS Graviton, Apple Silicon, embedded Linux routers, Android native `.so` libraries) all run AArch64:

- **Protect `x30` against ROP/JOP:** Compile production ARM64 services with `-mbranch-protection=standard` (enabling **PAC** Pointer Authentication on `x30` via `paciasp`/`autiasp` and **BTI** Branch Target Identification landing pads). Without PAC, a stack overflow overwriting saved `x30` hijacks control flow just like an `x86_64` saved `rip` overwrite.
- **Avoid `atoi()` in C parsers:** In real firmware and CLI tools, `atoi()` silently swallows non-numeric suffixes and overflows unpredictably; replace it with `strtoul()`/`strtol()` plus `errno` and `endptr` validation.
- **Audit unknown ARM64 blobs systematically:** Check `readelf -n` for `NT_GNU_PROPERTY_TYPE_0` (confirming PAC/BTI flags), scan for direct Linux syscalls (`svc #0` paired with `mov x8, #...` syscall IDs), and run `qemu-aarch64 -strace` inside an isolated container to observe runtime syscalls before touching `gdb-multiarch`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/automation/sui.gif)
