---
title: "picoCTF 2022 — Basic-Mod1 & Basic-Mod2"
description: "Cryptography walkthrough for picoCTF 2022 basic-mod1 and basic-mod2: practicing modulo 37 alphabet mapping and modular multiplicative inverses mod 41 in Python."
pubDate: "2025-12-23"
slug: "picoctf-2022-basic-mod1-and-mod2"
category: "Crypto"
series: "picoctf"
seriesOrder: 16
difficulty: "Beginner"
tags: ["picoctf", "crypto", "encoding", "automation", "ctf", "rsa"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 4
---

# picoCTF 2022 — Basic-Mod1 & Basic-Mod2

Halloo **SuiiKawaii** dessu!! Before jumping into RSA attacks in CTFs, you MUST feel comfortable with **modular arithmetic** and **modular multiplicative inverses**. **picoCTF 2022 — basic-mod1 & basic-mod2** are two awesome math warm-ups that make Python's `pow(n, -1, m)` second nature!

![Suisei Math](/assets/images/wsl/hi.gif)

## Task

Both challenges provide a `message.txt` file containing space-separated integers:

1. **`basic-mod1`:**
   - Take each number **modulo `37`** (`n % 37`).
   - Map `0–25` → `A–Z`, `26–35` → `0–9`, `36` → `_`.
   - Wrap the result inside `picoCTF{...}`.
2. **`basic-mod2`:**
   - Take each number **modulo `41`**, then compute its **modular inverse mod `41`**.
   - Map `1–26` → `A–Z`, `27–36` → `0–9`, `37` → `_`.
   - Wrap the result inside `picoCTF{...}`.

---

## A little bit of Theory

For a prime modulus `p` (like `41`) and an integer `a` not divisible by `p`, the **modular multiplicative inverse** `a⁻¹ mod p` is the unique integer `x ∈ [1, p-1]` satisfying:

```text
(a * x) ≡ 1 (mod p)
```

This exact operation is the backbone of RSA private-key generation (`d = e⁻¹ mod φ(N)`). Since Python 3.8+, computing a modular inverse requires zero external libraries:

```python
inv = pow(a, -1, 41)
```

---

## Solution

### Part 1 — Solving `basic-mod1` (`mod 37`)

```python
import string

ALPHABET_MOD1 = string.ascii_uppercase + string.digits + "_"  # 0..25=A..Z, 26..35=0..9, 36=_

with open("message.txt") as f:
    nums = [int(x) for x in f.read().split()]

decoded = "".join(ALPHABET_MOD1[n % 37] for n in nums)
print(f"picoCTF{{{decoded}}}")
```

### Part 2 — Solving `basic-mod2` (Modular Inverse `mod 41`)

Notice the 1-based mapping (`1..26 = A..Z`, `27..36 = 0..9`, `37 = _`):

```python
import string

ALPHABET_MOD2 = string.ascii_uppercase + string.digits + "_"

with open("message.txt") as f:
    nums = [int(x) for x in f.read().split()]

chars = []
for n in nums:
    inv = pow(n % 41, -1, 41)
    chars.append(ALPHABET_MOD2[inv - 1])

print(f"picoCTF{{{''.join(chars)}}}")
```

Run both scripts against their respective `message.txt` files and you get both flags cleanly!

---

## Troubleshooting & Defense

- **Off-by-one character mismatch?** Double-check `basic-mod1` is **0-indexed** (`0 → 'A'`), whereas `basic-mod2` is **1-indexed** (`1 → 'A'`) because `0` has no modular inverse!
- **Python version < 3.8?** Older Python lacked `pow(a, -1, p)` — use Fermat's Little Theorem instead since `41` is prime: `pow(a, 41 - 2, 41)`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
