---
title: "picoCTF 2021 — Mind Your Ps and Qs"
description: "RSA cryptography walkthrough for picoCTF 2021 Mind Your Ps and Qs: factoring a small RSA modulus N to compute phi(N), private exponent d, and plaintext."
pubDate: "2026-05-14"
slug: "picoctf-2021-mind-your-ps-and-qs"
category: "Crypto"
series: "picoctf"
seriesOrder: 35
difficulty: "Beginner"
tags: ["picoctf", "crypto", "rsa", "modular-arithmetic", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2021 — Mind Your Ps and Qs

Halloo **SuiiKawaii** dessu!! Your classic first RSA math challenge in CTFs! **picoCTF 2021 — Mind Your Ps and Qs** shows why RSA modulus bit-length matters so much.

![Suisei](/assets/images/picoctf/suisei-4.gif)

## Task

You receive `values` containing `c` (ciphertext), `n` (small ~256-bit modulus), and `e = 65537`.

---

## A little bit of Theory

- RSA relies on the difficulty of factoring `N = p × q`.
- When `N` is small (under ~300 bits), factoring tools (`factordb`, `sympy.factorint`, or `yafu`) split `N` into `p` and `q` in seconds.
- Once you have `p` and `q`: `phi = (p - 1) * (q - 1)`, `d = pow(e, -1, phi)`, and `m = pow(c, d, n)`.

---

## Solution

```python
from Crypto.Util.number import long_to_bytes

# Replace with your challenge values and factored primes p, q:
c = 0  # ciphertext integer from values
e = 65537
p = 0  # prime factor 1 of n
q = 0  # prime factor 2 of n

n = p * q
phi = (p - 1) * (q - 1)
d = pow(e, -1, phi)
m = pow(c, d, n)
print(long_to_bytes(m).decode())
```

---

## Troubleshooting & Defense

- Production RSA keys must be at least **2048–4096 bits** generated with a CSPRNG and proper OAEP padding.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
