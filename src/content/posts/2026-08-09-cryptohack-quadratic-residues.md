---
title: "CryptoHack — Quadratic Residues & Euler's Criterion"
description: "CryptoHack Mathematics walkthrough: testing quadratic residues modulo prime p using Euler's Criterion and finding modular square roots."
pubDate: "2025-10-04"
slug: "cryptohack-quadratic-residues"
category: "Crypto"
series: "cryptohack"
seriesOrder: 9
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "modular-arithmetic", "automation"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — Quadratic Residues & Euler's Criterion

Halloo **SuiiKawaii** dessu!! How do you take a **square root modulo a prime `p`**? Let us explore **Quadratic Residues** (vital for Elliptic Curves & Rabin cryptosystems!).

![Suisei](/assets/images/picoctf/suisei-7.gif)

## Task

Given `p = 29` and `ints = [14, 6, 11]`, identify which integer is a quadratic residue mod 29 and find its smaller square root.

---

## A little bit of Theory

- `x` is a quadratic residue mod odd prime `p` iff **Euler's Criterion** holds: `pow(x, (p - 1) // 2, p) == 1`.
- If `a` is a square root (`a² ≡ x mod p`), then `p - a` is the second square root!

---

## Solution

```python
p = 29
ints = [14, 6, 11]

for x in ints:
    if pow(x, (p - 1) // 2, p) == 1:
        roots = [a for a in range(1, p) if (a * a) % p == x]
        print(f"QR={x}, roots={roots}, smaller={min(roots)}")
```

---

## Troubleshooting & Defense

- For large primes `p ≡ 3 (mod 4)`, you don't need a loop at all — the square root is directly `pow(x, (p + 1) // 4, p)`!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
