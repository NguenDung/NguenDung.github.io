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
readingTime: 6
---

When a challenge or incident-triage dump hands you a scrambled ASCII blob—something like `krxlXGU{...}` or `Ta _7N6D49...`—blindly pasting it into random web decoders wastes time. You can classify most classical ciphers in under fifteen seconds just by checking **what did not change**: the character set, punctuation positions, and raw letter frequencies.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## Fingerprinting Mystery Ciphertext in Seconds

Across picoCTF warmups (`mod 26`, `caesar`, `Atbash`, `rail-fence`, `substitution0`–`2`, and `New Caesar`), the underlying plaintext is almost always ordinary English prose wrapped around `picoCTF{...}`. Rather than guessing blind, walk a short structural decision tree:

```text
  Mystery ASCII Ciphertext
     |
     +--> Non-alphabetic chars / spaces look scrambled (e.g. digits, '_')?
     |       --> Likely Transposition (Rail Fence) or ASCII-wide shift (ROT47)
     |
     +--> Punctuation/braces intact, length of prefix == 7 (e.g. xxxxXXX{...})?
             |
             +--> Compute Index of Coincidence (IoC)
                    |-- IoC ~ 0.065 --> Monoalphabetic (Caesar / Atbash / Substitution)
                    |-- IoC ~ 0.040 --> Polyalphabetic (Vigenere) or modern XOR/stream
```

One important edge case trips beginners up: **sample variance on short strings**. If the ciphertext is just a 28-character flag with no surrounding paragraph, IoC fluctuates wildly. On short inputs, skip statistical IoC and look straight at **crib geometry**: `picoCTF{` has seven letters with a repeated `c` at positions 2 and 5 (`p-i-c-o-C-T-F`, ignoring case), which immediately eliminates or confirms monoalphabetic mappings.

---

## Substitution vs. Transposition: Why Invariants Leak Plaintext

Classical schemes split into two mathematical families—relabelling symbols (**substitution**) versus reordering positions (**transposition**)—and each leaves an unmistakable signature:

| Cipher | Mapping Rule | Key Space | Invariant That Leaks It |
|---|---|---|---|
| **Caesar / ROT-N** | $E(x) = (x + k) \bmod 26$ | 25 non-trivial shifts | IoC $\approx 0.067$; fixed offset between `p, i, c, o` |
| **Atbash** | $E(x) = (25 - x) \bmod 26$ | 0 (fixed involution) | Same IoC; `A↔Z`, `p→k`, `i→r`, `c→x`, `o→l` |
| **Monoalphabetic** | Arbitrary bijection $\pi$ on A–Z | $26! \approx 4 \times 10^{26}$ | IoC $\approx 0.067$; English digram/word shapes intact |
| **Rail Fence** | Zig-zag write across $k$ rails | Small integer $k \ge 2$ | **Exact** unigram counts (`e, t, a, o` match English) |

The **Index of Coincidence (IoC)** measures the probability that two letters picked uniformly at random from the ciphertext are identical:

$$\text{IoC} = \frac{\sum_{i=0}^{25} f_i (f_i - 1)}{N(N - 1)}$$

Because English letter probabilities $p_i$ are heavily skewed (`e` alone is ~12.7%), natural English yields $\sum p_i^2 \approx 0.0667$, whereas uniform random letters yield $1/26 \approx 0.0385$. Any cipher that preserves a 1-to-1 letter map or simply shuffles character positions leaves the numerator $\sum f_i(f_i - 1)$ untouched, preserving that `~0.067` English signature.

---

## Automating Caesar, Atbash & Rail Fence Triage

Instead of eyeballing 25 rotations manually, score every candidate shift with Pearson's **chi-squared ($\chi^2$) statistic** against English letter frequencies—lowest $\chi^2$ wins:

```python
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
    return sum(((counts[ch] - n * freq) ** 2) / (n * freq) for ch, freq in ENG_FREQ.items())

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

For **Atbash**, note that $E(x) = 25 - x$ is its own inverse ($E(E(x)) = x$), so encrypting and decrypting use the exact same translation table (`python3` + `str.maketrans` or `tr 'A-Za-z' 'Z-Az-a'` in bash):

```bash
echo "krxlXGU{zgyzhs_xizxp_8z0uv5zp}" | tr 'A-Za-z' 'N-ZA-Mn-za-m' # ROT13 check
echo "krxlXGU{zgyzhs_xizxp_8z0uv5zp}" | tr 'A-Za-z' 'Z-Az-a'       # Atbash check
```

If IoC is near `0.067` and neither Caesar nor Atbash produces readable prose, inspect the top 5 raw letters (`Counter(text).most_common(5)`). When `e`, `t`, `a`, `o`, and `n` are already on top, you are looking at a **transposition** cipher.

---

## Rail Fence Mechanics, Edge Cases & Substitution Climbing

A **Rail Fence** cipher writes characters along a triangle wave of period $P = 2(k - 1)$ across $k$ rails, then concatenates rail 0, rail 1, ..., rail $k-1$. Two subtle implementation details often trip manual solvers:
- **Does the fence include spaces and punctuation?** Most CTF variants (like picoCTF's `rail-fence`) transpose the **entire string** including spaces and `_`, which is why spaces appear scattered mid-word.
- **Uneven final cycles:** When string length $L$ is not a multiple of $2(k-1)$, middle rails receive a different number of characters than outer rails. Simulating the exact zig-zag index sequence first guarantees accurate rail slicing:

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

    rail_slices, idx = [], 0
    for r in range(rails):
        cnt = pattern.count(r)
        rail_slices.append(list(cipher[idx : idx + cnt]))
        idx += cnt

    return "".join(rail_slices[r].pop(0) for r in pattern)

for k in range(2, 7):
    print(f"k={k}:", decrypt_rail_fence("Ta _7N6D49hlg:W3D_H3C31N__A97ef sHR053F38N43DFD i33___N6", k))
```

What about a general 26-letter **monoalphabetic substitution**? Even though $26!$ keys rule out brute force, you rarely need hill climbing alone: **crib dragging** `picoCTF{` immediately pins 6 letters (`p, i, c, o, t, f`), single-letter words give `a`/`I`, apostrophe contractions (`'s`, `'t`, `n't`) pin `s, t, n`, and short-circuiting with bigram/quadgram log-likelihood breaks the remaining alphabet in milliseconds. Watch out for custom-alphabet twists like `New Caesar`, where nibbles are mapped into `a`–`p` before shifting—if only 16 distinct letters appear (`a`–`p`), think **base16 encoding + shift**, not 26-letter English!

---

## Real-World Detection & Why Modern Systems Use AEAD

Historical substitution and single-byte XOR tricks still show up in the wild—not in cryptography libraries, but in **malware droppers, phishing URL obfuscators, and sloppy "encrypted" license tokens**:

- **Threat hunting & detection:** Incident responders detect obfuscated payloads using byte-frequency/IoC scans, entropy thresholds, and YARA rules targeting known XOR/ROT patterns of `http://`, `powershell`, or MZ headers.
- **Engineering standard:** Production confidentiality requires **authenticated encryption with associated data (AEAD)**—specifically `AES-256-GCM` or `ChaCha20-Poly1305`—with fresh CSPRNG nonces per message. Unlike deterministic maps, AEAD makes identical plaintexts indistinguishable and rejects a single flipped bit on verification.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
