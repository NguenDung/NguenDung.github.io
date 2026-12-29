---
title: "CryptoHack — RSA Shared Prime Factor (Batch GCD)"
description: "CryptoHack RSA pitfall walkthrough: factoring two weak RSA moduli instantly via Euclid's math.gcd(N1, N2) when entropy pools reuse a prime."
pubDate: "2026-01-04"
slug: "cryptohack-rsa-shared-prime-gcd"
category: "Crypto"
series: "cryptohack"
seriesOrder: 15
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "rsa", "modular-arithmetic"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — RSA Shared Prime Factor (Batch GCD)

Halloo **SuiiKawaii** dessu!! Factoring a 2048-bit RSA modulus takes longer than the age of the universe — **unless** two keys accidentally share a prime `p`!!

![Suisei](/assets/images/homelab/Suiw.gif)

## Task

Given multiple public keys `N_1, N_2, ...`, find a pair sharing a prime factor and decrypt the target ciphertext.

---

## A little bit of Theory

- If `N_1 = p * q_1` and `N_2 = p * q_2`, then **`math.gcd(N_1, N_2) == p`** computes in microseconds!
- Real-world 2012 studies ("Mining Your Ps and Qs") famously factored thousands of real IoT/router HTTPS keys this exact way due to low boot-time entropy.

---

## Solution

```python
import math
from Crypto.Util.number import long_to_bytes

def factor_shared(moduli):
    for i in range(len(moduli)):
        for j in range(i + 1, len(moduli)):
            g = math.gcd(moduli[i], moduli[j])
            if g > 1 and g != moduli[i]:
                return i, j, g, moduli[i] // g
    return None
```

---

## Troubleshooting & Defense

- Defense: always generate cryptographic keys from an OS CSPRNG (`/dev/urandom` / `getrandom()`) after boot entropy initialization.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
