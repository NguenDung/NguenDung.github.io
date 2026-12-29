---
title: "picoCTF 2023 — Two-Sum"
description: "Integer overflow walkthrough for picoCTF 2023 Two-Sum: understanding 32-bit signed integer wrap-around (INT_MAX) in C arithmetic."
pubDate: "2026-10-12"
slug: "picoctf-2023-two-sum"
category: "Pwn"
series: "picoctf"
seriesOrder: 55
difficulty: "Beginner"
tags: ["picoctf", "pwn", "memory-corruption", "elf-internals"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2023 — Two-Sum

Halloo **SuiiKawaii** dessu!! Memory corruption isn't only buffer overflows — **signed integer overflow** causes massive real-world CVEs too! Let us study **picoCTF 2023 — Two-Sum**.

![Suisei](/assets/images/picoctf/suisei-9.gif)

## Task

Audit `flag.c`: the challenge asks for two positive 32-bit integers `n1 > 0` and `n2 > 0` whose sum `n1 + n2` is **negative** (`< 0`)!

---

## A little bit of Theory

- A 32-bit signed `int` ranges from `-2,147,483,648` (`-2^31`) to **`+2,147,483,647`** (`INT_MAX = 0x7FFFFFFF`).
- Adding `1` to `2147483647` flips the sign bit (`0x80000000`), wrapping around to `-2147483648` — a classic **two's-complement integer overflow**!

---

## Solution

Send `2147483647` and `1` to the isolated challenge prompt:

```text
n1: 2147483647
n2: 1
# n1 > 0 && n2 > 0 is TRUE, and (int)(n1 + n2) == -2147483648 < 0!
```

---

## Troubleshooting & Defense

- In real C/C++ code, check for overflow **before** adding (`if (a > INT_MAX - b)`) or use compiler builtins like `__builtin_add_overflow(a, b, &res)`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
