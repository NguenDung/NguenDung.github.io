---
title: "CryptoHack — RSA Small Public Exponent (e = 3 Root)"
description: "CryptoHack RSA pitfall walkthrough: why unpadded RSA with e = 3 breaks via a direct integer cube root when m^3 < N."
pubDate: "2025-12-20"
slug: "cryptohack-rsa-small-exponent-e3"
category: "Crypto"
series: "cryptohack"
seriesOrder: 14
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "rsa", "modular-arithmetic"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — RSA Small Public Exponent (e = 3 Root)

Halloo **SuiiKawaii** dessu!! What happens if an RSA implementation uses `e = 3` without random padding and encrypts a short message? Modulo `N` never even wraps around!!

![Suisei](/assets/images/markdown/suii.gif)

## Task

Decrypt a ciphertext `c = m^3 mod N` where `m^3 < N` (so `c == m^3` literally over the integers!).

---

## A little bit of Theory

- If `m < N^(1/3)`, then `m^3 < N`, meaning the modulus `N` plays **zero role**!
- Taking an exact integer cube root (`gmpy2.iroot(c, 3)` or binary search in pure Python) recovers `m` instantly without factoring `N`!

---

## Solution

```python
from Crypto.Util.number import long_to_bytes

def exact_icbrt(c: int) -> int:
    lo, hi = 0, 1 << ((c.bit_length() + 2) // 3 + 1)
    while lo < hi:
        mid = (lo + hi) // 2
        if mid ** 3 < c: lo = mid + 1
        else: hi = mid
    return lo

# When m^3 < N, m = exact_icbrt(c):
# print(long_to_bytes(exact_icbrt(c)).decode())
```

---

## Troubleshooting & Defense

- This is why standard RSA uses **`e = 65537`** AND randomized **OAEP padding** so `m` always spans the full modulus bit length!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
