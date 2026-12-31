---
title: "picoCTF — Classical Ciphers Review: Caesar, Atbash, Rail Fence & Substitution"
description: "A structured breakdown of classical substitution and transposition ciphers encountered in CTF warmups and why frequency analysis breaks them immediately."
pubDate: "2023-07-16"
slug: "picoctf-2024-classic-ciphers-review"
category: "Crypto"
series: "picoctf"
seriesOrder: 37
difficulty: "Beginner"
tags: ["picoctf", "crypto", "classical-cipher", "frequency-analysis", "encoding", "aes", "threat-hunting"]
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're reviewing **picoCTF — Classical Ciphers: Caesar, Atbash, Rail Fence & Substitution**. Early crypto challenges often hand you a scrambled ASCII string with no hint about which historical cipher produced it. Knowing how each cipher transforms characters—and which statistical invariants survive—lets you fingerprint and break them in seconds.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Challenge Context

Across picoCTF warmups (`mod 26`, `caesar`, `Atbash`, `rail-fence`, `substitution0`–`2`, and `New Caesar`), challenges typically hide a flag wrapped in `picoCTF{...}` or a short English paragraph inside a monoalphabetic map or character permutation. Instead of randomly pasting ciphertext into online decoders, a systematic triage workflow tells you immediately which family you're looking at.

---

## Taxonomy: Substitution vs. Transposition & Statistical Fingerprints

Classical ciphers fall into two structural categories, and each leaves a distinct mathematical fingerprint:

| Cipher | Operation | Key Space | Statistical Fingerprint |
|---|---|---|---|
| **Caesar / ROT-N** | $E(x) = (x + k) \bmod 26$ | 25 non-trivial shifts | IoC $\approx 0.067$; flag prefix length (`7`) preserved |
| **Atbash** | $E(x) = (25 - x) \bmod 26$ | 0 (fixed involution) | Same IoC; `A↔Z`, `p→k`, `i→r`, `c→x`, `o→l` |
| **Monoalphabetic** | Arbitrary permutation $\pi$ of A–Z | $26! \approx 4 \times 10^{26}$ | IoC $\approx 0.067$; unigram/bigram frequencies intact |
| **Rail Fence** | Zig-zag transposition across $k$ rails | Small integer $k \ge 2$ | **Exact** English letter counts (`e`, `t`, `a` match plaintext) |

A quick way to distinguish **monoalphabetic/transposition** ciphers from **polyalphabetic** (Vigenère) or modern random ciphertexts is the **Index of Coincidence (IoC)**—the probability that two randomly drawn letters from the text are identical:

$$\text{IoC} = \frac{\sum_{i=0}^{25} f_i (f_i - 1)}{N(N - 1)}$$

Natural English scores around `0.0667`, whereas uniform random text scores `1/26 ≈ 0.0385`. Because Caesar, Atbash, monoalphabetic substitution, and Rail Fence only relabel or reorder letters without flattening letter frequencies, every one of them preserves English's `~0.067` IoC!

---

## Step-by-Step Analysis & Automated Triage

We can combine IoC calculation with a $\chi^2$ (chi-squared) English letter-frequency scorer in Python to auto-solve Caesar and Atbash in one pass:

```python
import string
from collections import Counter

ENG_FREQ = {
    "a": 0.0817, "b": 0.0149, "c": 0.0278, "d": 0.0425, "e": 0.1270,
    "f": 0.0223, "g": 0.0202, "h": 0.0609, "i": 0.0697, "j": 0.0015,
    "k": 0.0077, "l": 0.0403, "m": 0.0241, "n": 0.0675, "o": 0.0751,
    "p": 0.0193, "q": 0.0010, "r": 0.0599, "s": 0.0633, "t": 0.0906,
    "u": 0.0276, "v": 0.0098, "w": 0.0236, "x": 0.0015, "y": 0.0197, "z": 0.0007,
}

def index_of_coincidence(text: str) -> float:
    letters = [c.lower() for c in text if c.isalpha()]
    n = len(letters)
    if n < 2:
        return 0.0
    counts = Counter(letters)
    return sum(v * (v - 1) for v in counts.values()) / (n * (n - 1))

def chi_squared_score(text: str) -> float:
    letters = [c.lower() for c in text if c.isalpha()]
    n = len(letters) or 1
    counts = Counter(letters)
    return sum(
        ((counts[ch] - n * freq) ** 2) / (n * freq)
        for ch, freq in ENG_FREQ.items()
    )

def caesar_shift(text: str, k: int) -> str:
    out = []
    for ch in text:
        if "a" <= ch <= "z":
            out.append(chr((ord(ch) - 97 - k) % 26 + 97))
        elif "A" <= ch <= "Z":
            out.append(chr((ord(ch) - 65 - k) % 26 + 65))
        else:
            out.append(ch)
    return "".join(out)
```

If `index_of_coincidence` is near `0.065` and none of the 25 Caesar shifts (nor Atbash) yields readable English, check whether the raw letter counts already look like English (`e`, `t`, `a`, `o`, `i`, `n` at the top). If yes, you have a **transposition** cipher such as Rail Fence.

---

## Breaking Monoalphabetic & Rail Fence Ciphers in Python

Rail Fence writes characters diagonally down and up across $k$ rails and reads off row by row. Decrypting is just a simulation of the zig-zag coordinates to know how many characters belong to each rail:

```python
def decrypt_rail_fence(cipher: str, rails: int) -> str:
    if rails <= 1 or rails >= len(cipher):
        return cipher
    pattern, row, step = [], 0, 1
    for _ in cipher:
        pattern.append(row)
        if row == 0:
            step = 1
        elif row == rails - 1:
            step = -1
        row += step

    # Slice ciphertext per rail length, then walk the zig-zag back out
    rail_slices = []
    idx = 0
    for r in range(rails):
        cnt = pattern.count(r)
        rail_slices.append(list(cipher[idx : idx + cnt]))
        idx += cnt

    return "".join(rail_slices[r].pop(0) for r in pattern)

for k in range(2, 7):
    print(f"k={k}:", decrypt_rail_fence("Ta _7N6D49hlg:W3D_H3C31N__A97ef sHR053F38N43DFD i33___N6", k))
```

And what about a general 26-letter **monoalphabetic substitution**? Even though $26!$ keys make brute force impossible, crib dragging (`picoCTF{` gives you `p, i, c, o, t, f`—6 distinct letters immediately!) plus quadgram hill-climbing or `quipqiup`-style pattern matching on punctuation-delimited words solves it in under a second:

```bash
python3 -c '
s = "krxlXGU{zgyzhs_xizxp_8z0uv5zp}"
atbash = str.maketrans(
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "zyxwvutsrqponmlkjihgfedcbaZYXWVUTSRQPONMLKJIHGFEDCBA"
)
print(s.translate(atbash))
'
# Output: picoCTF{atbash_crack_8a0fe5ak}
```

---

## Key Takeaways & Modern Cryptographic Contrast

- **Encoding vs. Encryption:** Atbash and ROT13 have zero secret key—they are fixed encodings, not ciphers.
- **Why classical ciphers fail:** Preserving unigram frequencies or deterministic character maps leaks plaintext structure immediately under statistical analysis.
- **Modern standard:** Production systems rely on authenticated encryption with associated data (AEAD) such as `AES-GCM` or `ChaCha20-Poly1305` with fresh random 96-bit nonces so identical plaintexts produce indistinguishable, integrity-protected ciphertexts.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
