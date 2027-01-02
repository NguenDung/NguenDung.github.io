---
title: "picoCTF 2023 — Reverse & ASCII FTW"
description: "ELF static analysis walkthrough for picoCTF 2023 Reverse and ASCII FTW: extracting embedded strings and reading stack-initialized ASCII hex bytes."
pubDate: "2026-09-17"
slug: "picoctf-2023-reverse-and-ascii-ftw"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 25
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "gdb", "encoding", "x86-64"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 6
---

# picoCTF 2023 — Reverse & ASCII FTW

Running `strings` on `ret` surfaces the flag in one second, yet the exact same command returns nothing useful on `asciiftw`—even though both ELF binaries are unstripped 64-bit PIE executables from picoCTF 2023. That contrast captures a fundamental compiler storage difference: string literals live as contiguous byte arrays in `.rodata`, whereas stack-initialized `char` arrays get split into immediate operands inside executable `.text` machine code.

![Suisei](/assets/images/aboutme/suisei.gif)

---

## Initial ELF Triage

Before opening a disassembler or debugger, check binary format, linkage, and symbol table status on both targets:

```bash
$ file ret asciiftw
ret:      ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, not stripped
asciiftw: ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, not stripped
$ readelf -S ret | grep -E '\.text|\.rodata'
```

Both executables are Position Independent Executables (`ET_DYN` shared-object layout loaded at randomized ASLR bases) with symbol tables still intact (`not stripped`), meaning `main` and PLT stubs remain labeled in `objdump`, `readelf`, and GDB.

---

## Tracing `.rodata` Cross-References in `ret`

When C code declares `const char *flag = "picoCTF{...}";`, the compiler places a null-terminated byte sequence inside `.rodata` (an allocated, read-only, non-executable section) and emits a RIP-relative `lea` instruction in `.text` pointing to it. `strings` finds the literal by scanning raw printable runs across the whole file:

```bash
$ strings -t x -n 8 ret | grep -E "picoCTF\{[^}]+\}"
  2008 picoCTF{3lf_r3v3rs1ng_s1mpl3_...}
$ readelf -p .rodata ret
```

Passing `-t x` prints the hexadecimal file offset of every match. Why verify that offset against `.rodata` and `objdump -d -M intel ret`? Real binaries often carry unused library banners or intentional decoy strings. Because PIE executables use RIP-relative addressing (`lea rdi, [rip + disp32]`) so the kernel can randomize the base virtual address via ASLR without rewriting `.text` at load time, `objdump -d -M intel ret` resolves the target address automatically in a trailing `# 0x2008` comment. Confirming that `main` loads `0x2008` before calling `puts@plt` or `strcmp@plt` proves the literal is live program data rather than dead compiler metadata.

Another quick sanity check on `.rodata` is `objdump -s -j .rodata ret`, which prints both hex bytes and ASCII side-by-side—useful whenever two adjacent constants lack a clear separator or when non-printable bytes sit near the end of a buffer.

---

## How Stack Strings Break `strings` in `asciiftw`

`asciiftw` never stores a contiguous flag literal in `.rodata`. Instead, `main` allocates space on the stack and writes one ASCII byte at a time via `mov BYTE PTR [rbp-0x...], imm8`:

```nasm
$ objdump -d -M intel asciiftw | grep -A 12 "<main>:"
0000000000001149 <main>:
    1149: f3 0f 1e fa             endbr64
    114d: 55                      push   rbp
    114e: 48 89 e5                mov    rbp,rsp
    1151: c6 45 d0 70             mov    BYTE PTR [rbp-0x30],0x70
    1155: c6 45 d1 69             mov    BYTE PTR [rbp-0x2f],0x69
    1159: c6 45 d2 63             mov    BYTE PTR [rbp-0x2e],0x63
    115d: c6 45 d3 6f             mov    BYTE PTR [rbp-0x2d],0x6f
    1161: c6 45 d4 43             mov    BYTE PTR [rbp-0x2c],0x43
    1165: c6 45 d5 54             mov    BYTE PTR [rbp-0x2b],0x54
    1169: c6 45 d6 46             mov    BYTE PTR [rbp-0x2a],0x46
    116d: c6 45 d7 7b             mov    BYTE PTR [rbp-0x29],0x7b
```

Look at the machine code bytes on the left: `c6 45 d0 70` (`mov BYTE PTR`), `c6 45 d1 69`, `c6 45 d2 63`... Every single ASCII character (`0x70='p'`, `0x69='i'`, `0x63='c'`, `0x6f='o'`) is separated by three non-printable opcode and displacement bytes (`0xc6 0x45 0xd0`). Because `strings` defaults to a minimum run length of 4 consecutive printable bytes, the literal disappears completely from `strings` output.

Understanding stack growth direction is essential here—stacks on x86-64 grow **downward** toward lower memory addresses, so larger subtracted offsets from `RBP` sit at the *beginning* of the local array:

```text
Lower memory (RSP side)
  [rbp-0x30]  <-- 0x70 ('p')   buffer[0]
  [rbp-0x2f]  <-- 0x69 ('i')   buffer[1]
  [rbp-0x2e]  <-- 0x63 ('c')   buffer[2]
  ...
  [rbp-0x11]  <-- 0x7d ('}')   buffer[31]
Higher memory (RBP / saved frame)
```

Notice two compiler details in that prologue and store sequence:
- `endbr64` (`f3 0f 1e fa`) is an Intel CET (Control-flow Enforcement Technology) landing-pad instruction emitted by default on modern Linux toolchains so indirect jumps and calls validate legal targets.
- Unoptimized builds (`-O0`) emit 1-byte `mov BYTE PTR` writes, whereas `-O1`/`-O2` compilers frequently coalesce 4 or 8 characters into `mov DWORD PTR` or `movabs QWORD PTR` (`48 b8 ...`) in **little-endian** byte order, or load 16-byte XMM constants from `.rodata`—so always verify instruction width (`BYTE`, `DWORD`, `QWORD`) when scripting disassembly parsers.

For `asciiftw`'s `BYTE PTR` writes, sorting on the subtracted offset with `reverse=True` reconstructs the exact memory order even if the compiler reordered stores:

```python
import re
import subprocess

disasm = subprocess.check_output(["objdump", "-d", "-M", "intel", "asciiftw"], text=True)
matches = re.findall(r"mov\s+BYTE PTR \[rbp-(0x[0-9a-f]+)\],(0x[0-9a-f]+)", disasm)

stack_bytes = {int(offset, 16): int(val, 16) for offset, val in matches}
flag = "".join(chr(stack_bytes[off]) for off in sorted(stack_bytes, reverse=True))
print(flag)
```

---

## Dynamic Verification in GDB

When stack writes are interleaved with XOR loops or multi-width `DWORD`/`QWORD` stores, letting the CPU assemble the buffer and reading memory at the end of initialization is even faster than scripting a parser:

```text
$ gdb -q ./asciiftw
(gdb) disas main
...
   0x00000000000011c9 <+128>:   mov    BYTE PTR [rbp-0x11],0x7d
   0x00000000000011cd <+132>:   lea    rax,[rbp-0x30]
(gdb) b *main+132
(gdb) run
(gdb) x/s $rbp-0x30
0x7fffffffe120: "picoCTF{...}"
```

Breaking at `*main+132` works cleanly even under PIE because GDB resolves offsets relative to `main`'s runtime base address once ASLR maps the binary. Inspecting `$rbp-0x30` right before the comparison or `puts` call lets you verify the exact null-terminated buffer in memory without guessing endianness or instruction widths.

---

## Detection & Hardening Takeaways

Stack strings show up regularly in real malware droppers and C2 implants specifically to evade plain `strings` triage and naive literal YARA signatures. Defenders catch them using two complementary techniques:
- **Emulation-based extraction:** Tools like **FLOSS** (FLARE Obfuscated String Solver) symbolically emulate function prologues and stack writes to reconstruct stack strings and tight decoding loops automatically.
- **Bytecode-pattern YARA rules:** Rather than matching `"http://"` in `.rodata`, hunt for dense sequences of `c6 45 ?? ??` (`mov BYTE PTR [rbp+disp8], imm8`) or `48 b8` (`movabs`) instructions loading ASCII-range immediates inside `.text`.

On the engineering side, stripping symbols (`strip -s`) or splitting tokens onto the stack offers zero secret protection: immediate operands inside `.text` are part of the executable instructions themselves and remain permanently readable to any analyst with `objdump` or GDB.

Until next time — **Otsumachi!!** 💙☄️✨

![Wah](/assets/wah.gif)
