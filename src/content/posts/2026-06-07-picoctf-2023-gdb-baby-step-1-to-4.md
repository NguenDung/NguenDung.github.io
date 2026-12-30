---
title: "picoCTF 2023 — GDB Baby Step 1 → 4"
description: "GDB debugging series walkthrough for picoCTF 2023 GDB Baby Step 1, 2, 3, and 4: inspecting EAX registers, memory bytes, and function disassembly."
pubDate: "2026-09-11"
slug: "picoctf-2023-gdb-baby-step-1-to-4"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 51
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "gdb", "elf-internals", "x86-64"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2023 — GDB Baby Step 1 → 4

Halloo **SuiiKawaii** dessu!! Want to get lightning-fast with **GDB**? The **GDB Baby Step 1–4** quartet drills the exact four commands you use in every pwn/RE challenge!

![Suisei](/assets/images/picoctf/suisei-3.gif)

## Task

Inspect four small x86-64 ELF binaries (`debugger0_a` through `debugger0_d`) using GDB to extract register/memory/constant values.

---

## A little bit of Theory

- **Step 1:** `disas main` → read the constant moved into `eax` (`0x86342` → decimal `549698`).
- **Step 2:** Set a breakpoint right after the loop (`b *main+<offset>`), `run`, and inspect `p/d $eax`.
- **Step 3:** Inspect 4 raw bytes in memory (`x/4xb $rbp-0x4`) to see little-endian byte order.
- **Step 4:** Disassemble helper function `func1` (`disas func1`) to find the multiplier constant.

---

## Solution

```bash
gdb -q ./debugger0_a
(gdb) set disassembly-flavor intel
(gdb) disassemble main
# Step 2: break before ret and print decimal $eax
(gdb) b *(main+...)
(gdb) run
(gdb) print/d $eax
# Step 3: examine 4 bytes in hex
(gdb) x/4xb $rbp-0x4
```

---

## Troubleshooting & Defense

- Add `set disassembly-flavor intel` to `~/.gdbinit` so GDB always displays clean Intel syntax (`mov eax, 0x86342`) instead of AT&T!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
