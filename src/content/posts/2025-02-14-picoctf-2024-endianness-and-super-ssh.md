---
title: "picoCTF (2024) — Endianness & Super SSH"
description: "Converting ASCII strings between little-endian and big-endian hex representations in picoCTF Endianness, plus clean SSH port flags in Super SSH."
pubDate: "2025-02-14"
slug: "picoctf-2024-endianness-and-super-ssh"
category: "Linux"
series: "picoctf"
seriesOrder: 73
difficulty: "Beginner"
tags: ["picoctf", "encoding", "ssh", "bash-cli", "linux", "x86-64"]
comments: true
readingTime: 3
---

Halloo **SuiiKawaii** dessu!! ✨ **Endianness** and **Super SSH** are quick picoCTF 2024 General Skills drills that lock in two fundamentals every CTF player uses daily.

![Suisei Cheer](/assets/images/picoctf/suisei-9.gif)

## Endianness Converter One-Liner (Python)

```python
word = "suisei"
big_endian = word.encode().hex().upper()
little_endian = word.encode()[::-1].hex().upper()
print("Big Endian:   ", big_endian)
print("Little Endian:", little_endian)
```

Remember: x86/x86-64 CPUs store multi-byte values in **little-endian** order (least significant byte at lowest memory address), while network protocols use **big-endian**!

## Super SSH
Connecting to a custom SSH port uses `-p <PORT>` (lowercase `-p` for `ssh`, uppercase `-P` for `scp`):
```bash
ssh ctf-player@titan.picoctf.net -p <PORT>
```

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
