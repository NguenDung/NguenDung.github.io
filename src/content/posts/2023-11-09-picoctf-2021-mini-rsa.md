---
title: "picoCTF (2021) — Mini RSA"
description: "Recovering a small-exponent (e=3) unpadded RSA plaintext when m^3 barely exceeds the modulus n by testing small integer multiples c + k*n."
pubDate: "2023-11-09"
slug: "picoctf-2021-mini-rsa"
category: "Crypto"
series: "picoctf"
seriesOrder: 67
difficulty: "Intermediate"
tags: ["picoctf", "crypto", "rsa", "modular-arithmetic"]
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ In **Mini RSA**, the public exponent is tiny (`e = 3`), and the message is unpadded — except `m^3` wrapped around `n` a small number of times (`m^3 = c + k * n`).

![Suisei Focus](/assets/images/picoctf/suisei-3.gif)

## Exact Integer Cube-Root Solver

```python
import gmpy2

# Search small wraparound counts k until c + k*n is a perfect cube
for k in range(5000):
    root, exact = gmpy2.iroot(c + k * n, 3)
    if exact:
        pt = int(root).to_bytes((int(root).bit_length() + 7) // 8, "big")
        if b"picoCTF{" in pt:
            print(f"Found at k={k}:", pt.decode())
            break
```

## Lesson
Always pair RSA with **OAEP padding** and standard `e = 65537` so `m^e` wraps astronomically far past `n`.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
