---
title: "CTF Field Lab — RSA Weakness & Parameter Audit Checklist"
description: "Quick decision tree for auditing textbook RSA parameters (N, e, c) in CTF crypto challenges: small e, shared prime gcd, Fermat close primes, and Wiener."
pubDate: "2026-06-24"
slug: "ctf-lab-rsa-audit-checklist"
category: "Crypto"
series: "ctf-labs"
seriesOrder: 14
difficulty: "Intermediate"
tags: ["ctf-labs", "crypto", "rsa", "modular-arithmetic"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 4
---

# CTF Field Lab — RSA Weakness & Parameter Audit Checklist

Halloo **SuiiKawaii** dessu!! Whenever an RSA CTF drops `(N, e, c)` on your desk, walk this **5-point RSA audit decision tree** before writing heavy factoring code!

![Suisei](/assets/images/picoctf/suisei-8.gif)

## Task

Rapidly classify which mathematical weakness applies to a given RSA public key and ciphertext.

---

## A little bit of Theory

1. **Small `N` (< 300 bits):** Factor directly via `factordb` or ECM/QS.
2. **Tiny `e` (`e = 3`) & small message:** Test integer `e`-th root (`m^e < N`) or Hastad CRT if encrypted to `e` recipients.
3. **Multiple moduli `N_i`:** Test pairwise `math.gcd(N_i, N_j)` for shared primes.
4. **Close primes (`|p - q|` small):** Fermat factorization (`a = isqrt(N) + 1`, check if `a² - N` is a perfect square) cracks it in milliseconds!
5. **Huge `e` (tiny private `d`):** Wiener's continued-fraction attack recovers `d` when `d < (1/3) * N^(1/4)`.

---

## Solution

```python
import math

def fermat_factor(n: int, max_steps=100000):
    a = math.isqrt(n) + 1
    for _ in range(max_steps):
        b2 = a * a - n
        b = math.isqrt(b2)
        if b * b == b2:
            return a - b, a + b
        a += 1
    return None
```

---

## Troubleshooting & Defense

- Real cryptographic libraries (OpenSSL, BoringSSL, libsodium) generate independent random primes and mandate OAEP/PSS padding, preventing every single textbook pitfall above.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
