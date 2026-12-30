---
title: "CryptoHack — Elliptic Curves: Point Addition & Scalar Multiplication"
description: "Implementing finite-field elliptic curve point addition and double-and-add scalar multiplication over E(Fp): y^2 = x^3 + ax + b from scratch in Python."
pubDate: "2026-03-07"
slug: "cryptohack-elliptic-curves-point-addition"
category: "Crypto"
series: "cryptohack"
seriesOrder: 23
difficulty: "Advanced"
tags: ["cryptohack", "crypto", "modular-arithmetic", "automation", "rsa", "ecc", "ssh"]
officialUrl: "https://cryptohack.org/challenges/ecc/"
comments: true
readingTime: 5
---

Halloo **SuiiKawaii** dessu!! ✨ Elliptic Curve Cryptography (**ECC**) powers TLS 1.3, SSH `ed25519`, and modern passkeys using far smaller keys than RSA. Implementing the group law over a prime field $\mathbb{F}_p$ in 25 lines of Python makes the math click immediately!

![Suisei Focus](/assets/images/picoctf/suisei-8.gif)

## Finite-Field Point Addition & Double-and-Add in Python

```python
# Short Weierstrass curve: y^2 = x^3 + a*x + b (mod p)
O = None  # Point at infinity (group identity)

def ec_add(P, Q, a: int, p: int):
    if P is O: return Q
    if Q is O: return P
    x1, y1 = P
    x2, y2 = Q
    if x1 == x2 and (y1 + y2) % p == 0:
        return O
    if P == Q:
        lam = (3 * x1 * x1 + a) * pow(2 * y1, -1, p) % p
    else:
        lam = (y2 - y1) * pow(x2 - x1, -1, p) % p
    x3 = (lam * lam - x1 - x2) % p
    y3 = (lam * (x1 - x3) - y1) % p
    return (x3, y3)

def ec_mul(k: int, P, a: int, p: int):
    R, Q = O, P
    while k > 0:
        if k & 1:
            R = ec_add(R, Q, a, p)
        Q = ec_add(Q, Q, a, p)
        k >>= 1
    return R
```

Double-and-add computes $k \cdot P$ in $O(\log k)$ steps, while recovering $k$ from $(P, kP)$ is the **Elliptic Curve Discrete Logarithm Problem (ECDLP)**!

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
