---
title: "CTF Field Lab — ELF Internals, Sections, PLT & GOT Explained"
description: "Binary analysis reference explaining ELF headers, segments vs sections, lazy dynamic linking through PLT/GOT, and checksec mitigations."
pubDate: "2026-01-22"
slug: "ctf-lab-elf-headers-and-dynamic-linking"
category: "Reverse Engineering"
series: "ctf-labs"
seriesOrder: 5
difficulty: "Intermediate"
tags: ["ctf-labs", "reverse-engineering", "elf-internals", "pwn", "mitigations", "ghidra", "gdb"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 4
---

# CTF Field Lab — ELF Internals, Sections, PLT & GOT Explained

Halloo **SuiiKawaii** dessu!! Every Linux pwn & RE challenge is an **ELF binary**! Understanding `.text`, `.rodata`, `.plt`, and `.got.plt` makes GDB and Ghidra 10× clearer.

![Suisei](/assets/images/homelab/Suiw.gif)

## Task

Inspect ELF binary structure, shared library imports, and compile-time security mitigations cleanly with `readelf` and `checksec`.

---

## A little bit of Theory

- **`.text`:** Executable machine instructions (RX).
- **`.rodata`:** Read-only constants & string literals (R).
- **`.plt` & `.got.plt`:** Trampoline stubs and pointer table used by `ld-linux` to resolve `libc` functions (`puts`, `printf`) lazily at runtime.
- **Mitigations:** `RELRO` protects GOT, `Canary` detects stack smash, `NX` prevents executing stack data, `PIE` randomizes binary base address.

---

## Solution

```bash
file ./chall
checksec --file=./chall
readelf -h ./chall     # ELF header (entry point, architecture, PIE type)
readelf -S ./chall     # Section table (.text, .rodata, .got.plt, .bss)
readelf -r ./chall     # Relocation entries (GOT addresses)
ldd ./chall            # Linked shared libraries (libc path)
```

---

## Troubleshooting & Defense

- A `PIE` binary shows type `DYN (Position-Independent Executable)` in `readelf -h`, whereas non-PIE shows `EXEC`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
