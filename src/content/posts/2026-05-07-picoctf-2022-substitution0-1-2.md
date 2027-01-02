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
readingTime: 6
---

Pure keyspace arithmetic makes monoalphabetic substitution look deceptively strong: permuting 26 letters gives `26! ≈ 4.03 × 10²⁶` keys (~88.4 bits of theoretical entropy). Yet Shannon's **unicity distance** for English under a 26-letter permutation sits around just **28 characters**—because English prose carries roughly `3.2` bits of redundancy per letter out of $\log_2(26) \approx 4.70$ bits. Past thirty characters, only one key yields coherent English. **picoCTF 2022** demonstrates that collapse across `substitution0`, `substitution1`, and `substitution2`, peeling away structural hints one challenge at a time until only raw character statistics remain.

![Suisei](/assets/images/picoctf/suisei-6.gif)

---

## Progression Across `substitution0`, `1` & `2`

All three `message.txt` files apply a fixed 1-to-1 bijection over `A–Z` while leaving letter case, digits, and `{...}` flag braces untouched. Only the surrounding scaffolding disappears:

| Variant | Key Header | Word Spacing & Punctuation | Primary Attack Angle |
|---|---|---|---|
| `substitution0` | Line 1 (`26` letters) | Preserved | Direct inverse `str.maketrans` table |
| `substitution1` | Stripped | Preserved | Unigram/bigram stats + word-shape cribs + `picoCTF{` |
| `substitution2` | Stripped | Stripped in body (kept around `{...}`) | Crib-locked quadgram log-likelihood hill-climbing |

---

## Crib Extraction & Frequency Fingerprinting

Before writing any solver, inspect the top and bottom of each `message.txt` to check line endings and locate the 7-letter prefix before `{`:

```bash
head -n 3 substitution0/message.txt
# OHNFUMWSVZLXEGCPTAJDYIRKQB
#
# Mewa wa mey twuqhgty, jwdt wq ywa...

tail -n 2 substitution2/message.txt
# ...xqgfgcfxfyqjpct{...}
```

Two structural leaks hold across all three challenges—even when `substitution2` strips spaces and punctuation from the essay body:

1. **The `picoCTF{` crib locks six key slots immediately.** Because `p` and `C` map to distinct case-preserving instances of the same underlying bijection (`c` and `C` share letter index 2), matching the 7-letter prefix before `{` freezes `P`, `I`, `C`, `O`, `T`, and `F` (`20!` remaining letters). Even better, the repeated `c`/`C` positions inside `???????{` serve as an automatic consistency check that you grabbed the true flag prefix rather than stray text.
2. **English unigram, bigram, and Index of Coincidence signatures survive untouched.** Before even guessing mappings on an unknown ciphertext, compute its **Index of Coincidence (IoC)**: standard English prose scores near `0.0667`, whereas random uniform letters or long-key polyalphabetic ciphers drop toward `1/26 ≈ 0.0385`. Because a static bijection merely relabels symbols without flattening the histogram, IoC stays locked around `0.066`, `E, T, A, O, I, N, S, R` dominate the unigram counts, and `TH, HE, IN, ER, AN` top the consecutive-pair rankings.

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

Notice how `substitution1` lets you confirm high-frequency assignments by eye before coding anything: single-letter words must be `a` or `I`, three-letter high-frequency tokens (`xyz`) matching `T-H-E` expose three letters at once, and contractions (`'t`, `'s`, `'ll`) pin trailing consonants cleanly.

---

## Direct Bijection Inversion in `substitution0`

In `substitution0`, line 1 prints the exact 26-letter ciphertext alphabet mapped from `A..Z`. Inverting it with `str.maketrans` takes ten lines of Python:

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

Always `.strip()` line 1 and assert `len(set(...)) == 26`: a stray `\r` byte from CRLF line endings or a missing character would otherwise pass `str.maketrans` length checks only after shifting every subsequent mapping—or throw an opaque `ValueError` at runtime.

---

## Quadgram Log-Likelihood & Hill-Climbing (`substitution1` & `2`)

Once `substitution2` deletes spaces and punctuation from the prose body, word-boundary cribs disappear. The standard statistical replacement is **quadgram log-likelihood scoring** over a 4-character sliding window.

Why sum base-10 logarithms instead of multiplying probabilities? Multiplying 400 small probabilities (`~10^-4` each) immediately underflows 64-bit IEEE-754 floats to `0.0`. Summing log-probabilities keeps the objective numerically stable and strictly monotonic:

$$\text{Score}(T) = \sum_{i=0}^{N-4} \log_{10} P(T_{i..i+3})$$

Unseen 4-grams take a calibrated floor penalty (`log10(0.01 / total_corpus_quadgrams)`), rewarding swaps that turn noise like `XQGF` into `TION` or `THER`. Locking `P, I, C, O, T, F` upfront shrinks the search space from 26! down to 20!, and wrapping hill-climbing in random restarts prevents getting stuck on local plateaus (for example, when two medium-frequency letters like `M` and `W` or `D` and `L` temporarily trade places):

```text
   ct + "???????{" crib ──> Lock 6 known mappings (P,I,C,O,T,F)
                                    │
                                    ▼
   Randomize remaining 20 letters ──> Score via sum(log10 P(4-gram))
            ▲                                       │
            │  Swap two unlocked letters             ▼
            └────── Keep swap if new_score > current_score
```

Use a full English corpus table (such as Practical Cryptography's `english_quadgrams.txt`) with the solver below, scoring **only the essay body** so flag leetspeak or hex substrings never skew the language model:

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

    body_only = re.sub(r"[A-Za-z]{7}\{[^}]*\}", "", ct)

    def score(text: str) -> float:
        letters = "".join(c for c in text.upper() if "A" <= c <= "Z")
        return sum(quadgrams.get(letters[i : i + 4], floor) for i in range(len(letters) - 3))

    for _ in range(restarts):
        perm = free_p[:]
        random.shuffle(perm)
        mapping = {**locked, **dict(zip(free_c, perm))}
        cur_score = score(body_only.translate(build_table(mapping)))

        for _ in range(4000):
            a, b = random.sample(free_c, 2)
            mapping[a], mapping[b] = mapping[b], mapping[a]
            cand_body = body_only.translate(build_table(mapping))
            new_score = score(cand_body)
            if new_score > cur_score:
                cur_score = new_score
                if new_score > best_score:
                    best_score = new_score
                    best_text = ct.translate(build_table(mapping))
            else:
                mapping[a], mapping[b] = mapping[b], mapping[a]
    return best_text
```

---

## Rare-Letter Traps, Diffusion & Code Auditing

Automated n-gram climbers still hit three classic failure modes worth spotting early:
- **Greedy 2-swap local optima:** Because each step swaps only two letters at a time, pure greedy climbing (`new_score > cur_score`) can stall when three medium-frequency letters (such as `D`, `L`, and `W`) sit in a rotated 3-cycle where any single pair swap lowers the score slightly before the second swap fixes it. Running 25–30 independent random restarts—or accepting occasional slight score drops early on via a simulated annealing schedule (`random.random() < math.exp((new_score - cur_score) / T)`)—breaks cleanly out of those plateaus.
- **Under-sampled rare glyphs (`J, Q, X, Z`):** If `X` or `Z` never appears in the surrounding essay—or appears only inside a flag token—any swap between unused letters leaves the essay score identical. Always inspect the decoded `{...}` tokens directly and fix the last one or two rare consonants by hand.
- **Non-English or skewed text:** Scoring flag bodies packed with digits (`fr3qu3ncy`) breaks 4-gram continuity because stripped digits split adjacent letters into false 4-grams; excluding `{...}` from `body_only` as shown above prevents that noise.

From a cryptographic engineering standpoint, this trilogy illustrates **confusion without diffusion**. Changing one plaintext character alters only one ciphertext character at the same offset, preserving n-gram transitions and prefix alignment. Modern AEAD ciphers (`AES-256-GCM`, `ChaCha20-Poly1305`) mix a secret key with a unique per-message nonce so identical plaintexts encrypt to independent, uniform pseudorandom streams. In application security reviews, pair code review with a lightweight `semgrep` pattern flagging custom `str.maketrans` or fixed dictionary-lookup encryption helpers so rolled-your-own substitution ciphers never reach production.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/narnia/sui.gif)
