---
title: "picoCTF 2022 — Substitution 0, 1 & 2"
description: "Frequency analysis walkthrough for picoCTF 2022 substitution0, substitution1, and substitution2: cracking monoalphabetic substitution ciphers with English letter & bigram statistics."
pubDate: "2026-07-04"
slug: "picoctf-2022-substitution0-1-2"
category: "Crypto"
series: "picoctf"
seriesOrder: 20
difficulty: "Intermediate"
tags: ["picoctf", "crypto", "classical-cipher", "frequency-analysis"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 5
---

# picoCTF 2022 — Substitution 0, 1 & 2

Halloo **SuiiKawaii** dessu!! Classical ciphers are one of the best ways to build cryptographic intuition, because they show why a huge key space (`26! ≈ 4.03 × 10²⁶`) means nothing if statistical structure leaks straight through the ciphertext. Today we are walking through all three stages of the **picoCTF 2022 Substitution** trilogy—`substitution0`, `substitution1`, and `substitution2`—and turning manual guesswork into a clean, repeatable solver.

![Suisei](/assets/images/picoctf/suisei-8.gif)

## Challenge Progression & Key Space

Each challenge gives you a `message.txt` encrypted with a monoalphabetic substitution cipher, where every plaintext letter maps to a fixed permutation of the alphabet. Although exhaustive search over `26!` permutations is impossible, monoalphabetic substitution is a deterministic bijection with zero diffusion: identical plaintext letters always produce identical ciphertext letters.

The three challenges strip away helper metadata one layer at a time:

| Variant | Key Header Present? | Word Spacing & Punctuation | Primary Attack Angle |
|---|---|---|---|
| `substitution0` | Yes (Line 1) | Preserved | Direct inverse translation table |
| `substitution1` | No | Preserved | Unigram/bigram stats + word-length cribs + `picoCTF{` |
| `substitution2` | No | Stripped (except flag) | Quadgram log-likelihood hill-climbing + `picoCTF{` anchor |

---

## Initial Recon & Frequency Profiling

Before writing any solver, inspect the shape of `message.txt` across all three downloads: check line counts, whether spaces survive, and where the `picoCTF{...}` flag format sits. Preserving case is critical because `picoCTF{` gives you six distinct known mappings right away (`p`, `i`, `c`, `o`, `C`, `T`, `F` — note `c` and `C` share a letter, leaving six unique alphabetic mappings).

```bash
$ head -n 3 substitution0/message.txt
OHNFUMWSVZLXEGCPTAJDYIRKQB

Mewa wa mey twuqhgty, jwdt wq ywa...
$ tail -n 2 substitution2/message.txt
...xqgfgcfxfyqjpct{...}
```

Counting unigrams and bigrams in Python immediately surfaces the most common English letters (`E, T, A, O, I, N, S, R`) and frequent pairs (`TH, HE, IN, ER, AN`):

```python
from collections import Counter

with open("message.txt", "r", encoding="utf-8") as f:
    ciphertext = f.read()

alpha = [ch.upper() for ch in ciphertext if ch.isalpha()]
total = len(alpha)

print("Top unigrams:")
for ch, count in Counter(alpha).most_common(8):
    print(f"  {ch}: {count:4d} ({count / total * 100:.2f}%)")

bigrams = [alpha[i] + alpha[i + 1] for i in range(len(alpha) - 1)]
print("Top bigrams:")
for bg, count in Counter(bigrams).most_common(6):
    print(f"  {bg}: {count:4d}")
```

---

## Solving `substitution0`: Direct Key Inversion

In `substitution0`, the first line literally hands you the 26-letter substitution alphabet corresponding to `A..Z`. Because the cipher preserves uppercase and lowercase, building an inverse translation table with `str.maketrans` decrypts the entire file—including the flag—in one pass:

```python
import string

with open("substitution0/message.txt", "r", encoding="utf-8") as f:
    lines = f.read().splitlines()

cipher_key = lines[0].strip()
body = "\n".join(lines[1:])

assert len(cipher_key) == 26 and len(set(cipher_key.upper())) == 26

decode_table = str.maketrans(
    cipher_key.upper() + cipher_key.lower(),
    string.ascii_uppercase + string.ascii_lowercase,
)
print(body.translate(decode_table))
```

Notice the `assert` guard: verifying that the header actually contains 26 unique letters prevents silent partial translations if an extra space or carriage return (`\r`) slips into the file.

---

## Cracking `substitution1` & `substitution2` via Quadgram Hill-Climbing

Once the key header disappears in `substitution1`, single-letter words (`a`, `I`), contractions (`'t`, `'s`, `'re`), and three-letter patterns (`the`, `and`) narrow the key down quickly. In `substitution2`, however, whitespace and punctuation are removed from the body text, eliminating word-boundary hints.

At that point, **quadgram log-probability scoring** paired with crib locking handles both variants uniformly. First, lock the six letters revealed by the `???????{...}` flag crib (`picoCTF`), then swap pairs of unlocked letters whenever the swap increases total English quadgram score across the decoded text:

```python
import math
import random
import re
import string

# Minimal illustrative quadgram table; in practice load a full 4-gram corpus (e.g. Practical Cryptography)
QUADGRAMS = {
    "TION": 13.1, "NTHE": 12.9, "THER": 12.8, "THAT": 12.7,
    "OFTH": 12.6, "FTHE": 12.5, "THES": 12.4, "WITH": 12.3,
    "INTH": 12.2, "ATIO": 12.1, "PICO": 9.5,  "FLAG": 9.2,
}
FLOOR = 0.01

def score_english(text: str) -> float:
    letters = "".join(c for c in text.upper() if c.isalpha())
    return sum(
        QUADGRAMS.get(letters[i : i + 4], FLOOR)
        for i in range(len(letters) - 3)
    )

def extract_crib_map(ct: str) -> dict[str, str]:
    match = re.search(r"([A-Za-z]{7})\{", ct)
    if not match:
        return {}
    return {c.upper(): p for c, p in zip(match.group(1), "PICOCTF")}

def solve_hillclimb(ct: str, restarts: int = 25, steps: int = 4000) -> str:
    locked = extract_crib_map(ct)
    free_cipher = [c for c in string.ascii_uppercase if c not in locked]
    free_plain = [p for p in string.ascii_uppercase if p not in locked.values()]

    best_score, best_text = -1e9, ""
    for _ in range(restarts):
        perm = free_plain[:]
        random.shuffle(perm)
        mapping = {**locked, **dict(zip(free_cipher, perm))}
        current_score = score_english(ct.translate(str.maketrans(mapping)))

        for _ in range(steps):
            a, b = random.sample(free_cipher, 2)
            mapping[a], mapping[b] = mapping[b], mapping[a]
            candidate_text = ct.translate(
                str.maketrans(
                    "".join(mapping.keys()) + "".join(k.lower() for k in mapping),
                    "".join(mapping.values()) + "".join(v.lower() for v in mapping.values()),
                )
            )
            new_score = score_english(candidate_text)
            if new_score > current_score:
                current_score = new_score
                if new_score > best_score:
                    best_score, best_text = new_score, candidate_text
            else:
                mapping[a], mapping[b] = mapping[b], mapping[a]
    return best_text
```

Running this with a standard English 4-gram frequency file typically converges within a few restarts on `substitution1` and `substitution2`, exposing the readable flag inside `{...}` even with zero spaces in the surrounding paragraphs.

---

## Cryptographic Takeaways

Why do classical monoalphabetic ciphers fail so decisively? Shannon's design principles require **confusion** (obscuring the key-ciphertext relationship) and **diffusion** (spreading each plaintext bit's influence across many ciphertext bits). A static substitution table offers zero diffusion: every `E` still looks like `E` under a mask, and short cribs like `picoCTF{` propagate straight across the entire document. Modern ciphers avoid fixed-alphabet lookup tables entirely, using key-dependent stream keystreams or block modes like AES-GCM where identical plaintext blocks produce completely independent ciphertext blocks under fresh nonces.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
