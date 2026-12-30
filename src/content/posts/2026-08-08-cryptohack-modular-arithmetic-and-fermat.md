---
title: "CryptoHack — Modular Arithmetic & Fermat's Little Theorem"
description: "CryptoHack Mathematics walkthrough: fast modular exponentiation, Fermat's Little Theorem, and computing modular inverses mod prime p."
pubDate: "2025-09-18"
slug: "cryptohack-modular-arithmetic-and-fermat"
category: "Crypto"
series: "cryptohack"
seriesOrder: 8
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "modular-arithmetic", "ctf"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — Modular Arithmetic & Fermat's Little Theorem

Halloo **SuiiKawaii** dessu!! Three pillars of finite-field crypto in one quick study note: **Modular Reduction, Fermat's Little Theorem, and Modular Inverting**!

![Suisei](/assets/images/picoctf/suisei-6.gif)

## Task

Compute `273246787654^(65536) mod 65537` and find the inverse `3^(-1) mod 13`.

---

## A little bit of Theory

- **Fermat's Little Theorem:** If `p` is prime and `p ∤ a`, then `a^(p-1) ≡ 1 (mod p)`.
- Therefore `a^(p-2) ≡ a^(-1) (mod p)` — and `273246787654^65536 mod 65537` equals **`1`** instantly without computing a giant power!

---

## Solution

```python
print("Fermat check:", pow(273246787654, 65536, 65537))  # 1
print("3^-1 mod 13 :", pow(3, -1, 13))                   # 9 (since 3*9 = 27 ≡ 1 mod 13)
```

---

## Troubleshooting & Defense

- Always use Python's 3-argument `pow(base, exp, mod)` (square-and-multiply in `O(log exp)`) instead of `(base ** exp) % mod`!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
