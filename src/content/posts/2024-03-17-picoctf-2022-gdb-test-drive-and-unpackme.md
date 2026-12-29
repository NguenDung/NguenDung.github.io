---
title: "picoCTF (2022) — GDB Test Drive & Unpackme"
description: "Hands-on ELF reversing notes: skipping sleep() via GDB jump in GDB Test Drive, and unpacking UPX-compressed binaries cleanly in Unpackme."
pubDate: "2024-03-17"
slug: "picoctf-2022-gdb-test-drive-and-unpackme"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 69
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "gdb", "upx-unpacking", "ghidra"]
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ Both **GDB Test Drive** and **Unpackme** are essential beginner ELF exercises — teaching dynamic execution control in GDB and recognizing UPX-packed executables.

![Suisei RE](/assets/images/re/sui.gif)

## 1. GDB Test Drive — Skipping `sleep()`
The binary sleeps for `100000` seconds right before calling `rotate_encrypt` to print the flag. Inside GDB, break right before `sleep` and jump over the call:
```text
(gdb) disas main
(gdb) break *(main+99)
(gdb) run
(gdb) jump *(main+104)
```

## 2. Unpackme — Detecting & Unpacking UPX
Running `strings unpackme-upx | grep -i upx` immediately reveals `UPX!` signatures. Unpack it cleanly before opening in Ghidra:
```bash
upx -d unpackme-upx -o unpacked
file unpacked
```
Opening `unpacked` in Ghidra reveals a clean comparison against an integer constant (`0xb83cb` → `754635`) that decrypts and prints the flag!

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
