---
title: "picoCTF 2023 — Bit-O-Asm 1 → 4"
description: "x86-64 assembly reading walkthrough for picoCTF 2023 Bit-O-Asm 1, 2, 3, and 4: tracing mov, imul, add, cmp, and conditional jumps by hand."
pubDate: "2026-09-17"
slug: "picoctf-2023-bit-o-asm-1-to-4"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 52
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "elf-internals", "ctf", "x86-64"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2023 — Bit-O-Asm 1 → 4

Halloo **SuiiKawaii** dessu!! Reading raw Intel x86-64 assembly without even running a binary is a superpower! Let us walk through **Bit-O-Asm 1–4**.

![Suisei](/assets/images/picoctf/suisei-6.gif)

## Task

Given four short `.txt` disassembly dumps (`disassembler-dump0_a.txt` .. `_d.txt`), compute the final decimal value in `eax`.

---

## A little bit of Theory

- `mov eax, 0x30` loads `48`.
- `imul eax, edx` multiplies `eax` by `edx`.
- `cmp DWORD PTR [rbp-0x4], 0x9fe1a` followed by `jle` (jump if less than or equal) decides which branch (`sub` vs `add`) executes!

---

## Solution

```python
# Example verification for Bit-O-Asm 3 & 4 in Python:
# Step 3: eax = (0x9fe1a * 0x4) + 0x1f5
print("Bit-O-Asm 3:", (0x9fe1a * 0x4) + 0x1f5)

# Step 4: check branch condition on [rbp-0x4]
val = 0x9fe1a
val = val - 0x65 if val > 0x2710 else val + 0x65
print("Bit-O-Asm 4:", val)
```

---

## Troubleshooting & Defense

- Double-check signed vs unsigned comparisons (`jle`/`jg` are signed; `jbe`/`ja` are unsigned) whenever reading `cmp` branches!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
