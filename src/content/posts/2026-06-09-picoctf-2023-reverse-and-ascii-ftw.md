---
title: "picoCTF 2023 — Reverse & ASCII FTW"
description: "ELF static analysis walkthrough for picoCTF 2023 Reverse and ASCII FTW: extracting embedded strings and reading stack-initialized ASCII hex bytes."
pubDate: "2026-09-28"
slug: "picoctf-2023-reverse-and-ascii-ftw"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 53
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "gdb", "encoding", "x86-64"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2023 — Reverse & ASCII FTW

Halloo **SuiiKawaii** dessu!! Two speedy ELF static-analysis lessons: **Reverse** (plain `strings`) and **ASCII FTW** (stack-built ASCII hex constants)!

![Suisei](/assets/images/picoctf/suisei-7.gif)

## Task

Inspect `ret` (*Reverse*) and `asciiftw` (*ASCII FTW*) to recover their embedded flags.

---

## A little bit of Theory

- In `ret`, the flag resides verbatim in `.rodata`.
- In `asciiftw`, the compiler initializes a local `char[]` byte-by-byte with `mov BYTE PTR [rbp-0x...], 0x70` (`'p'`), `0x69` (`'i'`), etc. — either read the hex bytes from `objdump` or inspect the stack in GDB!

---

## Solution

### 1. Reverse
```bash
strings ret | grep -oE "picoCTF\{[^}]+\}"
```

### 2. ASCII FTW
```bash
objdump -d -M intel asciiftw | grep "BYTE PTR" | awk -F"," '{print $2}' | python3 -c '
import sys
print("".join(chr(int(line.strip(), 16)) for line in sys.stdin if line.strip().startswith("0x")))
'
```

---

## Troubleshooting & Defense

- Recognizing `0x70, 0x69, 0x63, 0x6f` as `pico` in disassembly immediately tells you a stack string is being built!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
