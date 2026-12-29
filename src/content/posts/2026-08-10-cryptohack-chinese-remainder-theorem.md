---
title: "CryptoHack — Chinese Remainder Theorem (CRT)"
description: "CryptoHack Mathematics walkthrough: solving simultaneous modular congruences using the Chinese Remainder Theorem (essential for Hastad's RSA broadcast attack)."
pubDate: "2025-10-21"
slug: "cryptohack-chinese-remainder-theorem"
category: "Crypto"
series: "cryptohack"
seriesOrder: 10
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "modular-arithmetic", "rsa"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — Chinese Remainder Theorem (CRT)

Halloo **SuiiKawaii** dessu!! The **Chinese Remainder Theorem (CRT)** shows up everywhere in CTF crypto — especially Hastad's Broadcast Attack and RSA-CRT optimizations!

![Suisei](/assets/images/picoctf/suisei-8.gif)

## Task

Find the unique `x mod (5 × 11 × 17)` satisfying `x ≡ 2 (mod 5)`, `x ≡ 3 (mod 11)`, and `x ≡ 5 (mod 17)`.

---

## A little bit of Theory

- For pairwise coprime moduli `n_i`, compute `N = ∏ n_i`, `N_i = N // n_i`, `y_i = pow(N_i, -1, n_i)`, and `x = ∑ (a_i * N_i * y_i) mod N`.

---

## Solution

```python
from math import prod

def crt(remainders, moduli):
    N = prod(moduli)
    total = 0
    for a, n in zip(remainders, moduli):
        Ni = N // n
        yi = pow(Ni, -1, n)
        total += a * Ni * yi
    return total % N

print("x =", crt([2, 3, 5], [5, 11, 17]))  # 872
```

---

## Troubleshooting & Defense

- Always verify pairwise coprimality (`math.gcd(n_i, n_j) == 1`) before applying standard CRT.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
