---
title: "CryptoHack — GCD & Extended Euclidean Algorithm"
description: "CryptoHack Mathematics walkthrough: computing Greatest Common Divisors and Bezout coefficients (u, v) via the Extended Euclidean Algorithm."
pubDate: "2025-09-05"
slug: "cryptohack-gcd-and-extended-euclidean"
category: "Crypto"
series: "cryptohack"
seriesOrder: 7
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "modular-arithmetic", "automation"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — GCD & Extended Euclidean Algorithm

Halloo **SuiiKawaii** dessu!! Stepping into CryptoHack **Mathematics**! The Euclidean & Extended Euclidean algorithms power almost every public-key cryptosystem.

![Suisei](/assets/images/picoctf/suisei-5.gif)

## Task

1. Compute `gcd(66528, 52920)`.
2. Find integers `u, v` such that `p*u + q*v = gcd(p, q)` for `p = 26513, q = 32321`.

---

## A little bit of Theory

- **Bézout's Identity** guarantees integers `u, v` exist with `a*u + b*v = gcd(a, b)`.
- When `gcd(a, m) == 1`, `a*u + m*v = 1` reduces mod `m` to `a*u ≡ 1 (mod m)` — meaning `u mod m` IS the modular inverse!

---

## Solution

```python
import math

print("GCD:", math.gcd(66528, 52920))

def egcd(a, b):
    if b == 0:
        return a, 1, 0
    g, x1, y1 = egcd(b, a % b)
    return g, y1, x1 - (a // b) * y1

g, u, v = egcd(26513, 32321)
print(f"g={g}, u={u}, v={v}, smaller={min(u, v)}")
```

---

## Troubleshooting & Defense

- Double-check your Bezout output with `assert p * u + q * v == g` before submitting.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
