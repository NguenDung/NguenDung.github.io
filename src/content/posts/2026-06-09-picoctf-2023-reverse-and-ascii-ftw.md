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
readingTime: 4
---

# picoCTF 2023 — Reverse & ASCII FTW

Halloo **SuiiKawaii** here! 💙✨ Let us tackle two clean x86-64 ELF reversing challenges from picoCTF 2023: **Reverse** and **ASCII FTW**. They pair nicely because one keeps its flag intact in `.rodata`, while the other constructs its flag byte-by-byte on the stack so `strings` never catches it.

![Suisei](/assets/images/picoctf/suisei-7.gif)

---

## Binary Triage & Section Layout

Whenever you receive an unknown binary, start by checking architecture, linkage, and symbol stripping before jumping straight into a disassembler:

```bash
$ file ret asciiftw
ret:      ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, not stripped
asciiftw: ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, not stripped
```

Both binaries are 64-bit Position Independent Executables (PIE) with symbols still intact (`not stripped`), meaning `main` and helper symbols appear clearly in `objdump` and GDB.

---

## Extracting `.rodata` Literals in Reverse

In **Reverse** (`ret`), the binary checks a user-supplied argument or prints a prompt while holding the target flag as a regular C string literal. C compilers place read-only string literals inside the `.rodata` section as contiguous null-terminated ASCII bytes. Running `strings` scans all printable byte sequences across the file:

```bash
$ strings -n 8 ret | grep -E "picoCTF\{[^}]+\}"
picoCTF{3lf_r3v3rs1ng_s1mpl3_...}
```

If you want to verify *where* that literal lives and confirm it is actually referenced by `main`, inspect `.rodata` directly with `readelf -p .rodata ret` or trace RIP-relative `lea` instructions in `objdump -d -M intel ret`. That distinction matters when binaries contain decoy strings: confirming a cross-reference (`xref`) from `main` or `puts@plt` proves the literal is live code rather than dead data left behind by a library or compiler artifact.

You can also inspect the raw hex dump of `.rodata` (`objdump -s -j .rodata ret`) to spot non-null-terminated chunks or adjacent constants that `strings` might merge together. Checking section alignment and string cross-references takes ten seconds and prevents chasing false leads on larger ELF targets.

---

## Decoding Stack-Constructed Strings in ASCII FTW

Running `strings` on `asciiftw` comes up empty for `picoCTF{`. Why? Because instead of storing a contiguous string literal in `.rodata`, the program initializes a local `char` array inside `main` one byte at a time using immediate `mov` instructions:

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

Spotting `0x70, 0x69, 0x63, 0x6f, 0x43, 0x54, 0x46, 0x7b` (`p i c o C T F {`) immediately confirms a stack-built string! Because `strings` looks for consecutive printable bytes inside the binary file, splitting characters across 4-byte `c6 45 <disp8> <imm8>` machine instructions breaks up the sequence with opcodes (`0xc6`, `0x45`, stack offsets).

Rather than assuming the compiler emitted those `mov` instructions in ascending memory order, parse **both** the `[rbp-0x...]` displacement and the immediate byte, then sort from the lowest stack address upward:

```python
import re
import subprocess

disasm = subprocess.check_output(["objdump", "-d", "-M", "intel", "asciiftw"], text=True)
matches = re.findall(r"mov\s+BYTE PTR \[rbp-(0x[0-9a-f]+)\],(0x[0-9a-f]+)", disasm)

# Smaller negative offset from RBP = higher address; larger hex = lower address (start of buffer)
stack_bytes = {int(offset, 16): int(val, 16) for offset, val in matches}
flag = "".join(chr(stack_bytes[off]) for off in sorted(stack_bytes, reverse=True))
print(flag)
```

Sorting `reverse=True` on the subtracted offset orders `[rbp-0x30]` before `[rbp-0x2f]`, reproducing the exact memory layout of the local `char` buffer.

---

## Live Verification Inside GDB

You can also let the binary assemble the stack buffer itself and inspect memory right after the prologue finishes:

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

Breaking right after the final `mov BYTE PTR` lets you read the assembled string straight out of `$rbp-0x30` with `x/s`, regardless of how the compiler interleaved the writes.

---

## Takeaways for Static Analysis & Build Hardening

Stack strings are one of the simplest ways compiled binaries hide indicators from naive `strings` triage—a technique common in both CTF challenges and real-world malware loaders. Combining `strings` with quick disassembly inspection (`objdump -d -M intel` or Ghidra) catches stack-constructed payloads immediately. Conversely, if you are building legitimate software, never rely on stack-split literals to hide API secrets or tokens: any analyst with a debugger or disassembler recovers them in seconds.

Until next time — **Otsumachi!!** 💙☄️✨

![Wah](/assets/wah.gif)
