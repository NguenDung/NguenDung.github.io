---
title: "picoCTF — The Numbers & Easy1"
description: "Classical crypto fundamentals walkthrough for The Numbers (A1Z26) and Easy1 (Vigenere table lookup) with clean Python one-liners."
pubDate: "2026-07-23"
slug: "picoctf-2019-the-numbers-and-easy1"
category: "Crypto"
series: "picoctf"
seriesOrder: 44
difficulty: "Beginner"
tags: ["picoctf", "crypto", "classical-cipher", "encoding"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF — The Numbers & Easy1

Halloo **SuiiKawaii** dessu!! Two fast classic crypto staples from picoGym: **The Numbers (A1Z26)** and **Easy1 (One-Time / Vigenere table)**!

![Suisei](/assets/images/picoctf/suisei-1.gif)

## Task

1. **The Numbers:** Decode `[16, 9, 3, 15, 3, 20, 6, "{", 20, 8, 5, ...]`.
2. **Easy1:** Decrypt `UFJKXQZQUNB` using key `SOLVECRYPTO`.

---

## A little bit of Theory

- **A1Z26** maps `1 → A`, `2 → B`, ..., `26 → Z` (`chr(64 + n)`).
- **Easy1** uses the standard Vigenere subtraction `(ord(c) - ord(k)) % 26 + 65`.

---

## Solution

```python
# 1. The Numbers (A1Z26)
nums = [16, 9, 3, 15, 3, 20, 6]
print("".join(chr(64 + n) for n in nums))  # PICOCTF

# 2. Easy1 (Vigenere)
ct, key = "UFJKXQZQUNB", "SOLVECRYPTO"
pt = "".join(chr((ord(c) - ord(k)) % 26 + 65) for c, k in zip(ct, key))
print(f"picoCTF{{{pt}}}")
```

---

## Troubleshooting & Defense

- Knowing A1Z26 (`16,9,3,15` = `PICO`) lets you spot numeric encodings on sight during any live CTF!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
