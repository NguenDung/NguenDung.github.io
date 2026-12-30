---
title: "CryptoHack — RSA Starter 1 → 4 (Keygen & Decryption)"
description: "CryptoHack RSA walkthrough: modular exponentiation, textbook RSA encryption, computing Euler totient phi(N), and deriving private exponent d."
pubDate: "2025-12-02"
slug: "cryptohack-rsa-starter-1-to-4"
category: "Crypto"
series: "cryptohack"
seriesOrder: 13
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "rsa", "modular-arithmetic", "ssh"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — RSA Starter 1 → 4 (Keygen & Decryption)

Halloo **SuiiKawaii** dessu!! Building RSA from scratch in 4 clean steps (**CryptoHack RSA Starter 1 → 4**)!

![Suisei](/assets/images/advice/suihi.gif)

## Task

1. Compute `101^17 mod 22663`.
2. Encrypt `m = 12` with `e = 65537`, `p = 17`, `q = 23`.
3. Compute `φ(p*q)` and private key `d = e^(-1) mod φ(N)`.

---

## A little bit of Theory

- **Keygen:** Choose distinct primes `p, q`; `N = p*q`; `φ(N) = (p-1)(q-1)`; choose `e = 65537`; compute `d = pow(e, -1, φ(N))`.
- **Encrypt:** `c = pow(m, e, N)`.
- **Decrypt:** `m = pow(c, d, N)`.

---

## Solution

```python
# Starter 1
print("S1:", pow(101, 17, 22663))

# Starter 2
p, q, e = 17, 23, 65537
N = p * q
print("S2:", pow(12, e, N))

# Starter 3 & 4
p4, q4 = 857504083339712752489993810777, 1029224947942998075080348647219
phi = (p4 - 1) * (q4 - 1)
d = pow(65537, -1, phi)
print("S4 private d:", d)
```

---

## Troubleshooting & Defense

- Textbook RSA (without OAEP/PSS padding) is deterministic and malleable — real TLS/SSH libraries always wrap RSA with OAEP (encryption) or PSS (signatures).

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
