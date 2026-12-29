---
title: "picoCTF 2023 — Rotation"
description: "Cryptography walkthrough for picoCTF 2023 Rotation: recognizing a shifted alphabet inside encrypted.txt and brute-forcing all 26 Caesar shifts with Python."
pubDate: "2025-12-19"
slug: "picoctf-2023-rotation"
category: "Crypto"
series: "picoctf"
seriesOrder: 15
difficulty: "Beginner"
tags: ["picoctf", "crypto", "classical-cipher", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2023 — Rotation

Halloo **SuiiKawaii** dessu!! Quick classical-crypto warm-up from **picoCTF 2023 — Rotation**: recognizing non-ROT13 Caesar shifts and building a tiny reusable Python brute-forcer!

![Suisei Rotation](/assets/images/krypton/sui.gif)

## Task

> *"You will find the flag after decrypting this file."*

You download **`encrypted.txt`**, which contains a short single-line string formatted with curly braces `{...}` and underscores — clearly a letter-only substitution!

---

## A little bit of Theory

A **Caesar (Rotation) cipher** shifts every alphabetic character `A–Z` and `a–z` by a fixed integer `k` modulo 26 while leaving digits, underscores, and punctuation untouched.
- **ROT13** (`k = 13`) is just one special case.
- Because the keyspace has only **25 non-trivial shifts**, brute-forcing every possible `k ∈ [1..25]` and matching the known prefix `picoCTF{` takes less than a millisecond!

---

## Solution

### 1. Inspect `encrypted.txt`

```bash
cat encrypted.txt
# xqkwKBN{z0bib1wv_l3kzgxb3l_...}
```

Compare the ciphertext prefix `xqkwKBN{` against `picoCTF{`:
- `'x' (23) - 'p' (15) = +8` (so shifting backward by 8 — or forward by `18` — restores `'p'`, `'i'`, `'c'`, `'o'`!).

### 2. Run a 26-shift Python solver

```python
with open("encrypted.txt", "r") as f:
    ct = f.read().strip()

def rot(text, k):
    res = []
    for c in text:
        if "a" <= c <= "z":
            res.append(chr((ord(c) - 97 + k) % 26 + 97))
        elif "A" <= c <= "Z":
            res.append(chr((ord(c) - 65 + k) % 26 + 65))
        else:
            res.append(c)
    return "".join(res)

for k in range(26):
    pt = rot(ct, k)
    if pt.startswith("picoCTF{"):
        print(f"[ROT-{k}] {pt}")
```

Or even quicker in Bash using `tr` for ROT-18:

```bash
cat encrypted.txt | tr 'A-Za-z' 'S-ZA-Rs-za-r'
```

---

## Troubleshooting & Defense

- **Numbers look unchanged?** Standard Caesar shifts only rotate letters `A-Z` / `a-z`; digits `0-9` and symbols `_ { }` stay intact.
- **Keep a snippet handy:** Having a tiny `rot()` helper in your CTF toolkit saves time whenever a challenge uses a non-13 rotation inside a multi-stage crypto puzzle.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
