---
title: "CryptoHack — RSA Common Modulus & Fermat Factoring"
description: "Mathematical analysis of two classic RSA key-generation mistakes: encrypting the same message under coprime exponents with a shared modulus, and choosing primes p, q too close together."
pubDate: "2025-12-03"
slug: "cryptohack-rsa-common-modulus-and-fermat"
category: "Crypto"
series: "cryptohack"
seriesOrder: 21
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "rsa", "modular-arithmetic"]
officialUrl: "https://cryptohack.org/challenges/rsa/"
comments: true
readingTime: 5
---

Halloo **SuiiKawaii** dessu!! ✨ Even when `p` and `q` are 1024-bit primes, bad RSA key generation lets pure number theory break the modulus in milliseconds.

![Suisei Sparkle](/assets/images/picoctf/suisei-6.gif)

## 1. Fermat's Factorization (When $|p - q|$ Is Small)
Write $n = a^2 - b^2 = (a - b)(a + b)$ where $a = \lceil \sqrt{n} \rceil$. If $p$ and $q$ were generated close together (e.g., `q = next_prime(p)`), `a^2 - n` hits a perfect square in just a few iterations!

```python
import math

def fermat_factor(n: int):
    a = math.isqrt(n) + 1
    b2 = a * a - n
    while math.isqrt(b2) ** 2 != b2:
        a += 1
        b2 = a * a - n
    b = math.isqrt(b2)
    return a - b, a + b
```

## 2. Common Modulus Attack
If the same plaintext $m$ is encrypted under the **same modulus $n$** with two coprime exponents $e_1, e_2$ ($\gcd(e_1, e_2) = 1$), Bézout's identity yields $s_1 e_1 + s_2 e_2 = 1$, allowing direct recovery:
$$m \equiv c_1^{s_1} \cdot c_2^{s_2} \pmod{n}$$

## Lesson
Always generate independent random primes from a CSPRNG and never share RSA moduli across keypairs!

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
