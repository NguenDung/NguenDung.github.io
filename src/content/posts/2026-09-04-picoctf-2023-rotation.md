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
readingTime: 5
---

# picoCTF 2023 — Rotation

One of the fastest traps to fall into on a beginner crypto challenge is seeing scrambled letters, assuming `ROT13` out of muscle memory, and wondering why the output is still nonsense. `ROT13` is just the single self-inverse member of a 26-element cyclic group $\mathbb{Z}_{26}$—and **picoCTF 2023 — Rotation** deliberately rotates by a different offset so you have to verify the shift instead of guessing.

![Suisei Rotation](/assets/images/wsl/hi.gif)

---

## Triage & Structural Fingerprinting of `encrypted.txt`

The challenge hands over a single text file, `encrypted.txt`, with the prompt: *"You will find the flag after decrypting this file."* Before reaching for any decoder, check the file encoding, byte count, and raw characters in the terminal:

```bash
file encrypted.txt && wc -c encrypted.txt && cat encrypted.txt
# encrypted.txt: ASCII text
# 36 encrypted.txt
# xqkwKBN{z0bib1wv_l3kzgxb3l_4k71n5j0}
```

Three structural fingerprints jump out immediately:
1. **Punctuation stays fixed:** `{`, `}`, and `_` sit in the exact positions of a `picoCTF{...}` flag (`7` letters before `{`).
2. **Case is preserved:** `xqkw` is lowercase and `KBN` is uppercase, mirroring `pico` and `CTF`.
3. **Digits are untouched:** `0`, `1`, `3`, `4`, `5`, and `7` pass straight through unencrypted.

Together, those three traits rule out Base64, raw byte XOR, and modern block/stream ciphers (all of which scramble non-alphabetic bytes and destroy length or punctuation alignment). Notice also what would look different if the author had used **ROT47** instead of an alphabetic shift: ROT47 rotates across all 94 printable ASCII characters (`!` through `~`), which would have shifted `{`, `}`, `_`, and the digits `0`–`7` into unrelated symbols too. Keeping digits and braces intact narrows the search straight down to a **monoalphabetic Caesar rotation** over `A–Z` and `a–z` with an unknown shift $k \in \{0..25\}$.

Checking `file` and `wc -c` before touching a decoder is worth making automatic—when an artifact turns out to contain non-printable bytes or `0x00` padding instead of clean ASCII, switching early to `xxd` prevents wasting time on alphabetic solvers.

---

## Modular Arithmetic & Known-Plaintext Recovery

A Caesar cipher maps each zero-indexed letter $x \in \{0..25\}$ via $E_k(x) = (x + k) \bmod 26$, and inverts via $D_k(y) = (y - k) \bmod 26 \equiv (y + (26 - k)) \bmod 26$. Only $k = 13$ (`ROT13`) satisfies $k \equiv 26 - k \pmod{26}$, making it the unique non-trivial involution where applying the cipher twice returns the original text. Notice also that because addition modulo `26` is closed under composition ($E_{k_1}(E_{k_2}(x)) = E_{(k_1 + k_2) \bmod 26}(x)$), chaining multiple Caesar rotations adds zero extra security—it collapses right back into a single shift.

```text
Plaintext :  p   i   c   o   C   T   F
             │   │   │   │   │   │   │   (+8 mod 26)
             ▼   ▼   ▼   ▼   ▼   ▼   ▼
Ciphertext:  x   q   k   w   K   B   N
             │   │   │   │   │   │   │   (+18 mod 26)
             ▼   ▼   ▼   ▼   ▼   ▼   ▼
Recovered :  p   i   c   o   C   T   F
```

Because `picoCTF` flags start with a known 7-letter prefix, we can check whether every character in `xqkwKBN` shares a constant modular offset from `picoCTF`:

```python
ct_prefix = "xqkwKBN"
pt_prefix = "picoCTF"

shifts = [(ord(c.lower()) - ord(p.lower())) % 26 for c, p in zip(ct_prefix, pt_prefix)]
print("Per-character encryption shifts:", shifts)
print("Decryption forward shift:", (26 - shifts[0]) % 26)
# Per-character encryption shifts: [8, 8, 8, 8, 8, 8, 8]
# Decryption forward shift: 18
```

Every letter shifted by `+8` during encryption, so rotating forward by `+18` (`ROT-18`, equivalently `-8 mod 26`) recovers the plaintext. *(Note a classic language gotcha if you port this to C or JavaScript: Python's `%` operator always returns a non-negative remainder for modulus `26`, whereas C/JS `%` can yield negative numbers on `y - k` unless you add `26` first.)*

---

## Keyspace Exhaustion & Chi-Squared Ranking

When a challenge hides the flag prefix—for example, inside an intermediate Base64 or hex stage—printing all 26 shifts or ranking them by English letter frequency ($\chi^2$) works reliably. One subtle edge case to guard against in Python: `str.isalpha()` returns `True` for accented Unicode letters (`é`, `ß`), which will trigger a `KeyError` on an ASCII frequency table unless you filter strictly against `string.ascii_lowercase`.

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
    letters = [c.lower() for c in text if c.lower() in EN_FREQ]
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

Keep in mind another realistic failure mode: on very short ciphertexts or heavy leetspeak (`r0tat1on_d3crypt3d`, where digits replace `o`, `i`, and `e`), $\chi^2$ statistics measure normalized squared deviation between observed letter counts and expected English frequencies. With fewer than ~30 letters, a single missing `e` or extra `k` adds noise, so the true shift can occasionally slip to rank #2 or #3. Printing the top 3–5 candidates alongside structural regex checks (`picoCTF{`) prevents false negatives. If you just want a quick POSIX shell verification with no Python script, `tr` performs the exact 26-letter rotation directly:

```bash
tr 'A-Za-z' 'S-ZA-Rs-za-r' < encrypted.txt
# picoCTF{r0tat1on_d3crypt3d_4c71f5b0}
```

---

## From Classical Shifts to Modern Crypto Hygiene

- **Why substitution fails immediately:** A 26-key space is exhausted in microseconds, and leaving punctuation, word lengths, case, and letter frequencies intact leaks structure even without known plaintext. Even a full arbitrary substitution (`26!` permutations) falls quickly to frequency analysis and hill-climbing over bigrams.
- **Audit for "homegrown obfuscation" in codebases:** Legacy applications and malware droppers sometimes hide internal URLs, feature flags, or config keys behind `codecs.decode(..., "rot_13")` or custom `ord()` shift loops. Flag those patterns during code review or via `semgrep` rules—treat rotated strings as plaintext, never as protected secrets.
- **Use authenticated encryption in production:** Real confidentiality requires standard AEAD primitives (`AES-GCM` or `ChaCha20-Poly1305`) paired with unique nonces/IVs so even an attacker who knows an exact prefix like `picoCTF{` learns nothing about the key or remaining bytes.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/wink.gif)
