---
title: "Dreamhack — Cross-Architecture RE: Reading ARM64 & MIPS in Ghidra"
description: "Comparing calling conventions across x86-64, AArch64, and MIPS binaries — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-05-18"
slug: "dreamhack-arm-and-mips-cross-arch-reversing"
category: "Reverse Engineering"
series: "dreamhack"
seriesOrder: 11
difficulty: "Intermediate"
tags: ["dreamhack", "reverse-engineering", "ghidra", "elf-internals"]
officialUrl: "https://dreamhack.io/"
featured: false
comments: true
readingTime: 5
---

Konbanwa, stargazers — **SuiiKawaii** here! 👋✨ In this note we walk through **Dreamhack — Cross-Architecture RE: Reading ARM64 & MIPS in Ghidra**, comparing how **AArch64** and **MIPS32** differ from x86-64 so you never misread an argument register, link register, or branch delay slot during firmware or cross-platform CTF reversing.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Initial Recon: Architecture & Endianness First

Before opening Ghidra, always inspect the ELF header with `readelf -h`. Unlike x86-64 (which is always little-endian), MIPS binaries appear in both big-endian (`ELF32 MSB`, `mips`) and little-endian (`ELF32 LSB`, `mipsel`) variants, and picking the wrong Ghidra language ID garbles every immediate constant.

```bash
$ readelf -h ./chal_arm64 | grep -E 'Data|Machine|Flags'
  Data:                              2's complement, little endian
  Machine:                           AArch64
  Flags:                             0x0

$ readelf -h ./chal_mips | grep -E 'Data|Machine|Flags'
  Data:                              2's complement, big endian
  Machine:                           MIPS R3000
  Flags:                             0x70001007, noreorder, pic, cpic, o32, mips32r2
```

Notice `o32` and `pic` in the MIPS flags — those tell Ghidra to use the **O32 ABI** and expect `$gp` (Global Pointer) relative addressing for external symbols.

---

## Calling Convention Comparison

Both ARM64 and MIPS are **load-store RISC architectures**: arithmetic instructions operate strictly on registers, and `bl` / `jal` store the return address in a dedicated **link register** (`X30` / `$ra`) rather than pushing it onto the stack.

| Feature | x86-64 (SysV ABI) | ARM64 (AAPCS64) | MIPS32 (O32 ABI) |
|---|---|---|---|
| **Int Arguments** | `RDI, RSI, RDX, RCX, R8, R9` | `X0` – `X7` (`W0` – `W7` 32-bit) | `$a0` – `$a3` (4 args; rest on stack) |
| **Return Value** | `RAX` | `X0` | `$v0`, `$v1` |
| **Link Register** | *(pushed onto stack by `call`)* | `X30` (`LR`) | `$ra` (`$31`) |
| **Stack / Frame** | `RSP` / `RBP` | `SP` / `X29` (`FP`) | `$sp` / `$fp` (`$30`) |
| **Call Instruction** | `call target` | `bl target` / `blr Xn` | `jal target` / `jalr $t9` |

---

## Reading AArch64 Idioms in Ghidra

In AArch64 disassembly, two patterns appear in almost every function:

1. **Pre-indexed frame setup**: `stp x29, x30, [sp, #-0x20]!` decrements `SP` by `0x20` *first* (`!`), then stores both the old frame pointer (`X29`) and return address (`X30`).
2. **PC-relative string/data loading (`ADRP` + `ADD`)**: Because 32-bit fixed instructions cannot encode a 64-bit pointer, ARM64 loads the 4 KiB page base with `adrp` and adds the 12-bit page offset with `add` (or `ldr`).

```asm
; AArch64 function calling check_flag(argv[1], 16)
00400840  fd 7b be a9    stp   x29, x30, [sp, #-0x20]! ; Save FP & LR, allocate 32 bytes
00400844  fd 03 00 91    mov   x29, sp
00400848  e0 0b 00 f9    str   x0, [sp, #0x18]         ; Save argc/arg
0040084c  00 00 00 90    adrp  x0, 0x411000            ; Load 4KB page containing .rodata
00400850  00 40 02 91    add   x0, x0, #0x90           ; X0 = 0x411090 ("Enter key: ")
00400854  db fe ff 97    bl    puts                    ; Call puts(X0)
00400858  21 02 80 52    mov   w1, #0x11               ; Arg 2 (W1 = 17)
0040085c  00 00 00 b0    adrp  x0, 0x412000
00400860  00 04 40 f9    ldr   x0, [x0, #0x8]          ; Load pointer from GOT/data
00400864  c0 ff ff 97    bl    check_flag              ; Call check_flag(X0, 17)
00400868  fd 7b c2 a8    ldp   x29, x30, [sp], #0x20   ; Restore FP & LR, post-increment SP
0040086c  c0 03 5f d6    ret                           ; Branch to X30
```

---

## Reading MIPS32: Watch the Branch Delay Slot!

MIPS has a classic hardware pipeline quirk that catches analysts off guard: **the single instruction immediately following any branch or jump (`jal`, `jalr`, `beq`, `jr $ra`) executes *before* the jump takes effect**. Compilers regularly place the *last argument setup* inside that **branch delay slot**.

```asm
; MIPS32 O32 PIC prologue & branch delay slot example
00400900  3c 1c 00 02    lui    $gp, 0x2               ; PIC setup: compute $gp from $t9
00400904  27 9c 87 10    addiu  $gp, $gp, -0x78f0
00400908  03 99 e0 21    addu   $gp, $gp, $t9
0040090c  27 bd ff e0    addiu  $sp, $sp, -0x20        ; Allocate stack frame
00400910  af bf 00 1c    sw     $ra, 0x1c($sp)         ; Save return address
...
00400930  8f 99 80 34    lw     $t9, -0x7fcc($gp)      ; Resolve puts() via GOT into $t9
00400934  03 20 f8 09    jalr   $t9                    ; Jump to puts()...
00400938  02 00 20 25    _move  $a0, $s0               ; DELAY SLOT: executes BEFORE puts()!
```

In Ghidra's Listing view, delay-slot instructions are indented or prefixed with `_` (`_move $a0, $s0`). If you read `00400934` and stop there, you will completely miss what `$a0` holds when `puts()` runs! Always check the `lw $t9, offset($gp)` + `jalr $t9` + delay slot triplet as a single logical call.

---

## Safe Verification with QEMU User-Mode & `gdb-multiarch`

Once Ghidra's decompiler recovers the key check or struct layout, verify behavior dynamically inside an isolated QEMU user-mode sandbox instead of trusting static interpretation alone:

```bash
# Run AArch64 or MIPS binary locally with target sysroot libraries
qemu-aarch64 -L /usr/aarch64-linux-gnu ./chal_arm64

# Debug under QEMU GDB stub on localhost:1234
qemu-mips -g 1234 -L /usr/mips-linux-gnu ./chal_mips &
gdb-multiarch -q ./chal_mips \
    -ex "set architecture mips" \
    -ex "set endian big" \
    -ex "target remote 127.0.0.1:1234" \
    -ex "b *0x400934" -ex "c"
```

- **Match sysroot endianness and ABI** (`/usr/mips-linux-gnu` vs `/usr/mipsel-linux-gnu`) or `ld.so` will fail before `_start`.
- **Annotate `$gp` and GOT tables early in Ghidra** (`Register` / `Set Register Values` on `$t9` if auto-analysis misses an indirect PIC call) so decompiled `FUN_...` stubs resolve cleanly to `strcmp`, `read`, or `memcmp`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/crypto/sui.gif)
