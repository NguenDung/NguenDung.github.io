---
title: "picoCTF (2019) — RSA Pop Quiz"
description: "Interactive RSA arithmetic drill covering n = p*q, Euler's totient phi(n), modular inverse d = e^-1 mod phi(n), and textbook encryption/decryption in Python."
pubDate: "2023-09-25"
slug: "picoctf-2019-rsa-pop-quiz"
category: "Crypto"
series: "picoctf"
seriesOrder: 65
difficulty: "Beginner"
tags: ["picoctf", "crypto", "rsa", "modular-arithmetic"]
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **RSA Pop Quiz** fires a rapid-fire series of RSA feasibility questions over `nc` — testing whether a missing parameter can be derived mathematically (`Y`) or is infeasible (`N`).

![Suisei Sparkle](/assets/images/picoctf/suisei-1.gif)

## Core RSA Equations Cheat Sheet

```python
# Given primes p, q and public exponent e:
n = p * q
phi = (p - 1) * (q - 1)
d = pow(e, -1, phi)            # private exponent (Python 3.8+)

# Encrypt / Decrypt integer message m:
c = pow(m, e, n)
m_recovered = pow(c, d, n)
```

## Key Checks
- Given `p` and `n` → `q = n // p` is trivial (`Y`).
- Given only `n` (large 1024-bit composite) and `e` → recovering `p`, `q`, or `phi(n)` is infeasible (`N`).
- Once you answer all rounds cleanly, decode the final integer `m` via `bytes.fromhex(hex(m)[2:])` to reveal the flag!

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
