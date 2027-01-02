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
readingTime: 7
---

# picoCTF 2022 — Substitution 0, 1 & 2

A monoalphabetic substitution key has `26! ≈ 4.03 × 10²⁶` possible permutations—roughly equivalent to an 88-bit symmetric key if measured purely by brute-force keyspace. Yet a couple of paragraphs of English text encrypted under a random permutation fall in under a second. Why? Because permuting letters without mixing neighboring characters preserves every single statistical fingerprint of the underlying language. The **picoCTF 2022** trilogy—`substitution0`, `substitution1`, and `substitution2`—strips away metadata one layer at a time to show how quickly frequency statistics and n-gram scoring break static substitution tables.

![Suisei](/assets/images/picoctf/suisei-6.gif)

---

## Three Stages, One Structural Weakness

Every challenge in the series provides a `message.txt` encrypted via a fixed 1-to-1 alphabet bijection that leaves case (`A–Z` vs. `a–z`), digits, and `{...}` braces intact. What changes across the three files is how much auxiliary structure remains:

| Variant | Key Header | Word Spacing & Punctuation | Primary Attack Angle |
|---|---|---|---|
| `substitution0` | Line 1 (`26` letters) | Preserved | Direct inverse `str.maketrans` lookup |
| `substitution1` | Removed | Preserved | Unigram/bigram stats + word-shape cribs + `picoCTF{` |
| `substitution2` | Removed | Stripped in body (kept in flag) | Crib-locked quadgram log-likelihood hill-climbing |

---

## Unigram, Bigram & Crib Fingerprinting

Before writing a solver, inspect the head and tail of each `message.txt` to confirm line endings, spacing, and where the `???????{...}` flag sits:

```bash
head -n 3 substitution0/message.txt
# OHNFUMWSVZLXEGCPTAJDYIRKQB
#
# Mewa wa mey twuqhgty, jwdt wq ywa...

tail -n 2 substitution2/message.txt
# ...xqgfgcfxfyqjpct{...}
```

Two immediate observations accelerate recovery across all three stages:
1. **The `picoCTF{` crib locks six unique letters automatically.** Because both `p` and `C` share a case-paired letter `c`/`C`, matching the 7-letter prefix before `{` pins `P`, `I`, `C`, `O`, `T`, and `F` (`20!` remaining letters—already much tighter, though still un-bruteforceable).
2. **English unigram and bigram distributions stay intact.** Even with zero word spaces (`substitution2`), the highest-frequency ciphertext letters map overwhelmingly to `E, T, A, O, I, N, S, R`, and the top repeating pairs map to `TH, HE, IN, ER, AN`.

```python
from collections import Counter

with open("message.txt", "r", encoding="utf-8") as f:
    ciphertext = f.read()

alpha = [ch.upper() for ch in ciphertext if "A" <= ch.upper() <= "Z"]
total = len(alpha)

for ch, count in Counter(alpha).most_common(8):
    print(f"{ch}: {count:4d} ({count / total * 100:.2f}%)")

bigrams = [alpha[i] + alpha[i + 1] for i in range(len(alpha) - 1)]
print("Top bigrams:", Counter(bigrams).most_common(6))
```

---

## Direct Key Inversion in `substitution0`

In `substitution0`, line 1 gives you the exact 26-character ciphertext alphabet corresponding to `A..Z`. Building a bidirectional case-preserving translation table with `str.maketrans` recovers the message immediately:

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

Validating `len(set(cipher_key.upper())) == 26` after `.strip()` prevents a common parser bug: trailing `\r` characters or accidental whitespace in Windows-formatted files silently corrupting the last letter mapping.

---

## Quadgram Log-Likelihood Hill-Climbing (`substitution1` & `substitution2`)

Once `substitution2` removes spaces and punctuation from the surrounding prose, single-letter (`a`, `I`) and three-letter (`the`, `and`) word-shape cribs vanish. The clean mathematical replacement is **quadgram log-likelihood scoring**.

Instead of multiplying probabilities of 4-character windows (which underflows IEEE-754 floats on long texts), sum base-10 log-probabilities over every overlapping 4-letter slice:

$$\text{Score}(T) = \sum_{i=0}^{N-4} \log_{10} P(T_{i..i+3})$$

Unseen 4-grams receive a heavy floor penalty (`log10(0.01 / total_corpus_quadgrams)`), strongly favoring swaps that turn gibberish like `XQGF` into `TION` or `THER`. Combined with `picoCTF{` crib locking and random restarts to escape local maxima, the optimization loop converges reliably:

```text
   ct + "???????{" crib ──> Lock 6 known mappings (P,I,C,O,T,F)
                                    │
                                    ▼
   Randomize remaining 20 letters ──> Score via sum(log10 P(4-gram))
            ▲                                       │
            │  Swap two unlocked letters             ▼
            └────── Keep swap if new_score > current_score
```

Here is a self-contained solver pattern; plug in a full English quadgram table (such as Practical Cryptography's `english_quadgrams.txt`) so unseen 4-grams take a calibrated floor score:

```python
import math
import random
import re
import string

def load_quadgrams(path: str) -> tuple[dict[str, float], float]:
    counts: dict[str, int] = {}
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            gram, cnt = line.split()
            counts[gram] = int(cnt)
    total = sum(counts.values())
    log_probs = {g: math.log10(c / total) for g, c in counts.items()}
    floor = math.log10(0.01 / total)
    return log_probs, floor

def extract_crib_map(ct: str) -> dict[str, str]:
    match = re.search(r"([A-Za-z]{7})\{", ct)
    return {c.upper(): p for c, p in zip(match.group(1), "PICOCTF")} if match else {}

def build_table(mapping: dict[str, str]) -> dict[int, int]:
    src = "".join(mapping.keys()) + "".join(k.lower() for k in mapping)
    dst = "".join(mapping.values()) + "".join(v.lower() for v in mapping.values())
    return str.maketrans(src, dst)

def solve_hillclimb(ct: str, quadgrams: dict[str, float], floor: float, restarts: int = 30) -> str:
    locked = extract_crib_map(ct)
    free_c = [c for c in string.ascii_uppercase if c not in locked]
    free_p = [p for p in string.ascii_uppercase if p not in locked.values()]
    best_score, best_text = float("-inf"), ""

    def score(text: str) -> float:
        letters = "".join(c for c in text.upper() if "A" <= c <= "Z")
        return sum(quadgrams.get(letters[i : i + 4], floor) for i in range(len(letters) - 3))

    for _ in range(restarts):
        perm = free_p[:]
        random.shuffle(perm)
        mapping = {**locked, **dict(zip(free_c, perm))}
        cur_score = score(ct.translate(build_table(mapping)))

        for _ in range(4000):
            a, b = random.sample(free_c, 2)
            mapping[a], mapping[b] = mapping[b], mapping[a]
            cand = ct.translate(build_table(mapping))
            new_score = score(cand)
            if new_score > cur_score:
                cur_score = new_score
                if new_score > best_score:
                    best_score, best_text = new_score, cand
            else:
                mapping[a], mapping[b] = mapping[b], mapping[a]
    return best_text
```

---

## Failure Modes & Modern Cipher Design

Even automated quadgram solvers hit predictable edge cases that practitioners should recognize:
- **Short ciphertexts (`< 100` letters):** Without enough 4-gram observations, rare letters (`J, Q, X, Z`) may settle into wrong slots inside the flag body even when the surrounding prose looks legible. Inspecting the decoded `{...}` tokens directly and pinning obvious English substrings inside the braces resolves the last few swaps cleanly.
- **Non-English or skewed corpora:** Hex digests, leetspeak inside flags, or non-English prose violate English 4-gram assumptions—which is why locking `picoCTF{` upfront and scoring only the surrounding essay prevents flag leetspeak from throwing off the key.

From an engineering perspective, this trilogy demonstrates Claude Shannon's core distinction between **confusion** and **diffusion**. Static substitution tables provide zero diffusion: changing one plaintext character alters exactly one ciphertext character, leaving n-gram statistics, word boundaries, and known prefixes exposed. Modern authenticated ciphers like **AES-GCM** and **ChaCha20-Poly1305** derive a fresh keystream per message from a secret key and unique nonce so identical plaintexts never yield correlated outputs—and in code reviews, static SAST rules (such as `semgrep` patterns flagging custom `maketrans` / character-map encryption helpers) catch homegrown substitution schemes before they ever ship.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/narnia/sui.gif)
