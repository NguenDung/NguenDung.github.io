---
title: "CryptoHack — Diffie-Hellman Starter 1 → 3"
description: "CryptoHack Diffie-Hellman walkthrough: working in multiplicative groups Z_p*, testing primitive root generators, and computing shared secrets."
pubDate: "2026-01-21"
slug: "cryptohack-diffie-hellman-starter-1-to-3"
category: "Crypto"
series: "cryptohack"
seriesOrder: 16
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "diffie-hellman", "modular-arithmetic"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — Diffie-Hellman Starter 1 → 3

Halloo **SuiiKawaii** dessu!! Mastering the math behind TLS key exchange in **CryptoHack Diffie-Hellman Starter 1 → 3**!

![Suisei](/assets/images/automation/sui.gif)

## Task

1. Find the multiplicative inverse of `209 mod 991`.
2. Find the smallest primitive element (generator `g`) of `F_28151`.
3. Compute Alice's public key `A = g^a mod p`.

---

## A little bit of Theory

- `g` is a **primitive root (generator)** mod prime `p` iff `g^((p-1)/q) ≢ 1 (mod p)` for every prime factor `q` of `p - 1`.
- Diffie-Hellman lets Alice (`A = g^a mod p`) and Bob (`B = g^b mod p`) arrive at the exact same shared secret `S = B^a ≡ A^b ≡ g^(ab) (mod p)` over a public channel!

---

## Solution

```python
# 1. Inverse in F_991
print("DH1:", pow(209, -1, 991))

# 2. Smallest generator of F_28151 (28150 = 2 * 5^2 * 563)
p = 28151
factors = [2, 5, 563]
for g in range(2, p):
    if all(pow(g, (p - 1) // q, p) != 1 for q in factors):
        print("DH2 smallest generator:", g)
        break
```

---

## Troubleshooting & Defense

- Modern TLS 1.3 prefers **Elliptic-Curve Diffie-Hellman (X25519 / P-256)** for smaller keys and much faster handshakes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
