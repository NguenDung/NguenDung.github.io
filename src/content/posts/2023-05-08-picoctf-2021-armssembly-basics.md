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
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're tackling **picoCTF — ARMssembly 0–2: Reading AArch64 Registers, Branches & Loops**. If you're used to `x86_64` disassembly, ARM64 can look alien at first glance, yet its fixed-width 32-bit instructions and orthogonal register naming actually make manual tracing surprisingly clean once you build the right mental model.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Challenge Context

The **ARMssembly** series (`ARMssembly 0`, `1`, and `2`) gives you raw AArch64 assembly files (`.S`) compiled from small C programs and asks for the decimal return value (`func`) for given CLI inputs, formatted in hex as `picoCTF{xxxxxxxx}`. Rather than guessing instruction semantics, our goal is to decode each block systematically into equivalent C logic and verify our answer with `qemu-aarch64` or Python.

---

## AArch64 Registers, Stack Frames & Calling Convention

Under the ARM 64-bit Procedure Call Standard (**AAPCS64**), every register and stack slot follows strict conventions:

- **`x0`–`x7` and `w0`–`w7`:** The first eight integer arguments enter in `x0` through `x7`, and the return value leaves in `x0` (or `w0` for 32-bit `int`/`unsigned int`). Writing to a `w` register modifies the lower 32 bits and **zero-extends** the upper 32 bits of its parent `x` register.
- **`x29` (`fp`), `x30` (`lr`), and `sp`:** `x29` is the frame pointer, `x30` is the link register holding the return address after `bl` (Branch with Link), and `sp` is the stack pointer, which hardware requires to stay 16-byte aligned.
- **Load-store memory model:** Arithmetic instructions like `add`, `sub`, and `lsl` never touch memory directly. Values move between stack slots and registers explicitly via `ldr` (load) and `str` (store), or `ldp`/`stp` for register pairs.

Consider a typical unoptimized GCC prologue and comparison block reminiscent of **ARMssembly 0**:

```asm
func0:
    sub     sp, sp, #16          // Allocate 16 bytes on stack
    str     w0, [sp, 12]         // Store arg1 at [sp + 12]
    str     w1, [sp, 8]          // Store arg2 at [sp + 8]
    ldr     w1, [sp, 12]         // Reload arg1 into w1
    ldr     w0, [sp, 8]          // Reload arg2 into w0
    cmp     w1, w0               // Compute (w1 - w0) and set NZCV flags
    bls     .L2                  // Branch if Lower or Same (unsigned <=)
    ldr     w0, [sp, 12]
    b       .L3
.L2:
    ldr     w0, [sp, 8]
.L3:
    add     sp, sp, #16          // Reclaim stack frame
    ret                          // Jump to address in x30 (lr)
```

Notice the subtle distinction in branch condition codes: `bls` (Branch if Lower or Same) checks **unsigned** `<=`, whereas `ble` checks **signed** `<=`. Watching signed (`lt`/`le`/`gt`/`ge`) versus unsigned (`lo`/`ls`/`hi`/`hs`) suffixes prevents subtle bugs when arguments cross `0x80000000`.

---

## Tracing Branches & Loops (ARMssembly 0–2 Mechanics)

Moving from `ARMssembly 0` to `1` and `2` introduces bit-shifts (`lsl`, `lsr`), conditional execution, and `while`/`for` loops compiled as bottom-tested branches:

- **Shift & arithmetic idioms (`ARMssembly 1`):** `lsl w0, w0, #w` or `mov w1, #83; lsl w0, w1, #2` computes `83 << 2 = 332`, followed by `sub` or `cmp` against zero (`cbz` / `b.eq`).
- **Loop lowering (`ARMssembly 2`):** GCC emits an unconditional jump `b .L_cond` to the loop condition at the bottom, evaluates the counter against the bound (`cmp w0, w1; blo .L_body`), and updates an accumulator in a stack slot.

Here is the C equivalent of a classic `ARMssembly 2` loop where `w0` is an unsigned 32-bit bound and the accumulator increments by `3` per iteration:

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

Because `acc` lives in a 32-bit `w` register (`add w0, w0, #3`), large inputs wrap modulo $2^{32}$! When `limit` is e.g. `4189623410`, the product `limit * 3` overflows 32 bits, so keeping the `& 0xffffffff` mask when evaluating by hand or in Python is essential.

---

## Cross-Checking by Assembling & Emulating Locally

Whenever you want 100% certainty on an edge case—like negative numbers or 32-bit wraparound—cross-compile the assembly snippet with `aarch64-linux-gnu-gcc` and run it directly under user-mode QEMU:

```bash
# Assemble challenge.S with a tiny C driver main.c and execute in user-mode QEMU
aarch64-linux-gnu-gcc -static -O0 chall.S -o chall_arm64
qemu-aarch64 ./chall_arm64 4189623410

# Or inspect compiler-generated AArch64 instructions directly
aarch64-linux-gnu-objdump -d -M reg-names-std chall_arm64 | grep -A 25 "<func"
```

When the binary simply computes a deterministic arithmetic loop with millions or billions of iterations, simulating $4 \times 10^9$ iterations in QEMU takes several seconds, whereas recognizing the closed-form loop invariant gives the exact 32-bit hex flag instantly in Python:

```python
def solve_armssembly2(arg1: int) -> str:
    # Closed-form equivalent of adding 3 across `arg1` iterations in 32-bit w-register
    result = (arg1 * 3) & 0xFFFFFFFF
    return f"picoCTF{{{result:08x}}}"

print(solve_armssembly2(4189623410))
# Output: picoCTF{...} (zero-padded 8-char lowercase hex)
```

---

## Key Takeaways for ARM64 Reversing

- Always map `[sp, #offset]` stack slots to named local variables before reading branch targets—unoptimized `-O0` code reloads every variable from the stack between instructions.
- Distinguish `wN` (32-bit, wraps at `0xffffffff`) from `xN` (64-bit) and track whether branch suffixes (`b.lt` vs `b.lo`) treat operands as signed or unsigned.
- Use `qemu-aarch64` alongside `gdb-multiarch` when stepping through unfamiliar instructions like `ubfx`, `csel`, or `madd` so your mental model stays grounded in actual CPU state.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
