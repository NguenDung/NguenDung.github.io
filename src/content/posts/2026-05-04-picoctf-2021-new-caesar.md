---
title: "picoCTF 2021 — New Caesar"
description: "Cryptography walkthrough for picoCTF 2021 New Caesar: inverting a custom 16-letter Base16 encoding and brute-forcing all 16 single-character shift keys."
pubDate: "2026-05-22"
slug: "picoctf-2021-new-caesar"
category: "Crypto"
series: "picoctf"
seriesOrder: 36
difficulty: "Intermediate"
tags: ["picoctf", "crypto", "classical-cipher", "encoding", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2021 — New Caesar

Halloo **SuiiKawaii** dessu!! A neat twist on Caesar! **picoCTF 2021 — New Caesar** splits every byte into two 4-bit nibbles (`a`–`p`) before shifting them.

![Suisei](/assets/images/picoctf/suisei-5.gif)

## Task

Analyze `new_caesar.py` and decrypt the provided 16-letter ciphertext string.

---

## A little bit of Theory

- `b16_encode` turns each 8-bit ASCII byte into 2 characters from the 16-letter alphabet `abcdefghijklmnop` (high 4 bits + low 4 bits).
- `shift` adds a single key character `k ∈ "a".."p"` modulo 16 — meaning there are only **16 possible keys** to brute-force!

---

## Solution

```python
import string

ALPHABET = string.ascii_lowercase[:16]
ct = "ihjghbjgjhfbhbfcfjflfjiifdfgffihfeigidfligigffihfjfhfhfhigfjfffjfeihihfdieieih"

def b16_decode(enc):
    out = ""
    for i in range(0, len(enc), 2):
        hi = ALPHABET.index(enc[i])
        lo = ALPHABET.index(enc[i + 1])
        out += chr((hi << 4) | lo)
    return out

for key in ALPHABET:
    unshifted = "".join(ALPHABET[(ALPHABET.index(c) - ALPHABET.index(key)) % 16] for c in ct)
    pt = b16_decode(unshifted)
    if all(32 <= ord(ch) < 127 for ch in pt):
        print(f"[key={key}] picoCTF{{{pt}}}")
```

---

## Troubleshooting & Defense

- Always inspect the `assert len(key) == 1` line in crypto source code — tiny keyspaces invite instant brute-force!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
