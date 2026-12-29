---
title: "CryptoHack — Baby-Step Giant-Step (Discrete Log)"
description: "CryptoHack Diffie-Hellman walkthrough: solving small discrete logarithms g^x ≡ h (mod p) in O(sqrt(p)) time using Shank's Baby-Step Giant-Step algorithm."
pubDate: "2026-02-03"
slug: "cryptohack-discrete-log-and-baby-step-giant-step"
category: "Crypto"
series: "cryptohack"
seriesOrder: 17
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "diffie-hellman", "modular-arithmetic", "automation"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — Baby-Step Giant-Step (Discrete Log)

Halloo **SuiiKawaii** dessu!! Naive discrete-log brute force takes `O(p)` steps — **Baby-Step Giant-Step (BSGS)** cuts that down to **`O(√p)`** using a classic space-time tradeoff!

![Suisei](/assets/images/aboutme/suisei.gif)

## Task

Solve `g^x ≡ h (mod p)` efficiently in Python for a 32-to-40-bit prime `p`.

---

## A little bit of Theory

- Write `x = i*m + j` where `m = ceil(√p)` and `0 ≤ i, j < m`.
- Then `g^(i*m + j) ≡ h (mod p)` becomes **`g^j ≡ h * (g^(-m))^i (mod p)`**.
- Precompute a hash table of all `m` baby steps `{pow(g, j, p): j}`, then step through giant steps `i = 0..m-1` until you hit a collision!

---

## Solution

```python
import math

def bsgs(g, h, p):
    m = math.isqrt(p) + 1
    baby = {pow(g, j, p): j for j in range(m)}
    factor = pow(g, -m, p)
    cur = h % p
    for i in range(m):
        if cur in baby:
            return i * m + baby[cur]
        cur = (cur * factor) % p
    return None

# Demo: solve 2^x ≡ 22 (mod 29)
print("x =", bsgs(2, 22, 29))  # 13, check: pow(2, 13, 29) == 22
```

---

## Troubleshooting & Defense

- This is why safe Diffie-Hellman primes must be **≥ 2048 bits** (and `p - 1` must have a large prime factor to resist Pohlig–Hellman as well!).

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
