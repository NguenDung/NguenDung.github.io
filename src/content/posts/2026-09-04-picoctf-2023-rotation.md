---
title: "picoCTF 2023 — Rotation"
description: "Cryptography walkthrough for picoCTF 2023 Rotation: recognizing a shifted alphabet inside encrypted.txt and brute-forcing all 26 Caesar shifts with Python."
pubDate: "2026-02-07"
slug: "picoctf-2023-rotation"
category: "Crypto"
series: "picoctf"
seriesOrder: 10
difficulty: "Beginner"
tags: ["picoctf", "crypto", "classical-cipher", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 4
---

# picoCTF 2023 — Rotation

Halloo **SuiiKawaii** dessu!! Today we are tackling **picoCTF 2023 — Rotation**, a beginner cryptography warm-up that looks like plain ROT13 at first glance until you test it and realize the alphabet was rotated by a different offset. Let's inspect the artifact, derive the shift mathematically, and build a clean solver you can reuse even when a challenge hides the flag prefix!

![Suisei Rotation](/assets/images/picoctf/suisei-3.gif)

---

## Challenge Context

> *"You will find the flag after decrypting this file."*

The challenge provides a single downloadable text artifact named `encrypted.txt`. There are no network services, binaries, or RSA parameters—just a ciphertext string waiting for classical cryptanalysis.

---

## Initial Recon & Ciphertext Inspection

Start by checking the file type, byte length, and raw contents in the terminal so we know whether we are dealing with Base64, hex, binary data, or an alphabetic substitution:

```bash
file encrypted.txt && wc -c encrypted.txt && cat encrypted.txt
# encrypted.txt: ASCII text
# 36 encrypted.txt
# xqkwKBN{z0bib1wv_l3kzgxb3l_4k71n5j0}
```

Look closely at the shape of that string:
- Curly braces `{` and `}` appear in the exact positions of a standard `picoCTF{...}` flag (`7` letters before `{`).
- Case is preserved (`xqkw` is lowercase, `KBN` is uppercase, matching `pico` and `CTF`).
- Digits (`0`, `1`, `3`, `4`, `5`, `7`) and underscores (`_`) remain untouched.

Those three observations immediately rule out Base64, XOR over raw bytes, and polyalphabetic ciphers with a changing key across non-letters: we are looking at a **monoalphabetic Caesar rotation** over `A–Z` and `a–z` with an unknown shift `k`.

---

## Caesar Cipher Mechanics & Known-Plaintext Shortcut

A Caesar cipher maps each letter index `x ∈ {0..25}` to `E_k(x) = (x + k) mod 26`, and decrypts via `D_k(y) = (y - k) mod 26` (equivalently shifting forward by `26 - k`). Because `picoCTF` challenges almost always follow a known flag format, we have a **7-character known plaintext** right at the start of the string: `picoCTF`.

Let's verify in Python whether every single letter of `xqkwKBN` shares the exact same modular distance to `picoCTF`:

```python
ct_prefix = "xqkwKBN"
pt_prefix = "picoCTF"

shifts = [(ord(c.lower()) - ord(p.lower())) % 26 for c, p in zip(ct_prefix, pt_prefix)]
print("Per-character encryption shifts:", shifts)
print("Decryption forward shift:", (26 - shifts[0]) % 26)
# Per-character encryption shifts: [8, 8, 8, 8, 8, 8, 8]
# Decryption forward shift: 18
```

Every single character shifted forward by `+8` during encryption (`p + 8 = x`, `i + 8 = q`, `c + 8 = k`, `o + 8 = w`, `C + 8 = K`, `T + 8 = B`, `F + 8 = N`). That confirms a pure **ROT-8** encryption (which we invert by rotating forward `+18`, i.e., `ROT-18`).

---

## Step-by-Step Analysis & Generalized Python Solver

In real CTFs, sometimes the flag prefix itself is encoded or absent (for example, inside an intermediate stage before Base64 decoding). Rather than hardcoding `startswith("picoCTF{")`, a great toolkit helper tries all 26 shifts **and** ranks candidates using English character-frequency chi-squared scoring (`χ²`) whenever no known prefix matches.

```python
import string
from collections import Counter

# Standard English letter frequencies (%)
EN_FREQ = {
    "e": 12.70, "t": 9.06, "a": 8.17, "o": 7.51, "i": 6.97, "n": 6.75,
    "s": 6.33, "h": 6.09, "r": 5.99, "d": 4.25, "l": 4.03, "c": 2.78,
    "u": 2.76, "m": 2.41, "w": 2.36, "f": 2.23, "g": 2.02, "y": 1.97,
    "p": 1.93, "b": 1.49, "v": 0.98, "k": 0.77, "j": 0.15, "x": 0.15,
    "q": 0.10, "z": 0.07,
}

def caesar_shift(text: str, k: int) -> str:
    lo = string.ascii_lowercase
    hi = string.ascii_uppercase
    trans = str.maketrans(lo + hi, lo[k:] + lo[:k] + hi[k:] + hi[:k])
    return text.translate(trans)

def chi_squared(text: str) -> float:
    letters = [c.lower() for c in text if c.isalpha()]
    total = len(letters) or 1
    counts = Counter(letters)
    return sum(((counts[ch] - (EN_FREQ[ch] / 100) * total) ** 2) / ((EN_FREQ[ch] / 100) * total) for ch in EN_FREQ)

with open("encrypted.txt", "r", encoding="utf-8") as fh:
    ct = fh.read().strip()

candidates = [(chi_squared(caesar_shift(ct, k)), k, caesar_shift(ct, k)) for k in range(26)]
for score, k, pt in sorted(candidates)[:3]:
    tag = " [MATCH]" if pt.startswith("picoCTF{") else ""
    print(f"k={k:2d} (chi2={score:6.2f}): {pt}{tag}")

# Output:
# k=18 (chi2= 41.84): picoCTF{r0tat1on_d3crypt3d_4c71f5b0} [MATCH]
# k= 4 (chi2=138.92): bqocOBR{d0fmf1az_p3odkbf3p_4o71r5n0}
# k= 7 (chi2=164.11): etrfREU{g0ipi1dc_s3rgnei3s_4r71u5q0}
```

And if you only have a shell on a minimal box with no Python needed, `tr` performs the exact same alphabet translation in one line—and you can verify reversibility immediately:

```bash
tr 'A-Za-z' 'S-ZA-Rs-za-r' < encrypted.txt
# picoCTF{r0tat1on_d3crypt3d_4c71f5b0}
```

---

## Key Takeaways

- **Keyspace exhaustion beats guessing:** A monoalphabetic shift has only 25 non-trivial keys; always check `range(26)` instead of assuming ROT13.
- **Known plaintext gives instant verification:** Comparing `xqkwKBN` against `picoCTF` proves both the shift (`8`) and the cipher type in one line of arithmetic.
- **Keep `str.maketrans` in your muscle memory:** Using `str.translate` is faster, cleaner, and less error-prone than manual `ord()`/`chr()` branching during live competitions.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
