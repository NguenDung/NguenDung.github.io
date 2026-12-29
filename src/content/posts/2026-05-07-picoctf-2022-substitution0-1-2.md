---
title: "picoCTF 2022 — Substitution 0, 1 & 2"
description: "Frequency analysis walkthrough for picoCTF 2022 substitution0, substitution1, and substitution2: cracking monoalphabetic substitution ciphers with English letter & bigram statistics."
pubDate: "2026-06-14"
slug: "picoctf-2022-substitution0-1-2"
category: "Crypto"
series: "picoctf"
seriesOrder: 39
difficulty: "Intermediate"
tags: ["picoctf", "crypto", "classical-cipher", "frequency-analysis"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — Substitution 0, 1 & 2

Halloo **SuiiKawaii** dessu!! Monoalphabetic substitution ciphers have `26!` possible keys — way too many to brute-force — yet **English frequency analysis** cracks them in seconds!

![Suisei](/assets/images/picoctf/suisei-8.gif)

## Task

Decrypt the `message.txt` ciphertexts across **substitution0** (key header given), **substitution1** (with spaces), and **substitution2** (spaces stripped).

---

## A little bit of Theory

- In English text, `E, T, A, O, I, N` dominate single-letter frequencies, `TH, HE, IN, ER` dominate bigrams, and `THE, AND` dominate trigrams.
- Even better, we know the exact crib `picoCTF{...}` appears near the bottom of each ciphertext!

---

## Solution

### 1. Count letter frequencies in Python

```python
from collections import Counter

with open("message.txt") as f:
    ct = f.read()

letters = [c.upper() for c in ct if c.isalpha()]
for ch, cnt in Counter(letters).most_common(10):
    print(f"{ch}: {cnt}")
```

### 2. Apply key map (for `substitution0`, the 26-letter key is literally Line 1!)

```python
import string

key = "OHNFUMWSVZLXEGCPTAJDYIRKQB"  # Line 1 of substitution0
table = str.maketrans(key + key.lower(), string.ascii_uppercase + string.ascii_lowercase)
print(ct.translate(table))
```

For `substitution1` & `substitution2`, seed your mapping with `picoCTF{` + single-letter words (`a`/`I`) and refine with hill-climbing / quadgram scoring (e.g., `quipqiup`).

---

## Troubleshooting & Defense

- Always preserve capitalization when matching `picoCTF{...}` — the mixed case `CTF` is a huge crib!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
