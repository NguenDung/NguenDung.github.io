---
title: "picoCTF 2022 — Vigenere"
description: "Classical polyalphabetic cipher walkthrough for picoCTF 2022 Vigenere: decrypting cipher.txt with the provided key CYLAB while preserving non-alphabetic characters."
pubDate: "2026-06-05"
slug: "picoctf-2022-vigenere"
category: "Crypto"
series: "picoctf"
seriesOrder: 38
difficulty: "Beginner"
tags: ["picoctf", "crypto", "classical-cipher", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — Vigenere

Halloo **SuiiKawaii** dessu!! Time for a quick Vigenere decoder script! **picoCTF 2022 — Vigenere** teaches careful key-index tracking over punctuation.

![Suisei](/assets/images/picoctf/suisei-7.gif)

## Task

Decrypt `cipher.txt` using the Vigenere key **`CYLAB`**.

---

## A little bit of Theory

- Vigenere shifts each letter `c` by the corresponding letter of the repeating key `K`, advancing the key index **only on alphabetic characters** (skipping digits, underscores, and braces!).

---

## Solution

```python
def vigenere_decrypt(ct, key):
    key = key.upper()
    out, ki = [], 0
    for ch in ct:
        if ch.isalpha():
            base = ord("A") if ch.isupper() else ord("a")
            shift = ord(key[ki % len(key)]) - ord("A")
            out.append(chr((ord(ch) - base - shift) % 26 + base))
            ki += 1
        else:
            out.append(ch)
    return "".join(out)

with open("cipher.txt") as f:
    print(vigenere_decrypt(f.read().strip(), "CYLAB"))
```

---

## Troubleshooting & Defense

- The #1 bug when coding Vigenere by hand is incrementing `ki` on `_` or `{` — always gate `ki += 1` inside `if ch.isalpha():`!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
