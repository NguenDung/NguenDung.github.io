---
title: "CryptoHack — Bytes and Big Integers"
description: "CryptoHack General walkthrough: converting arbitrary-precision RSA/crypto integers to UTF-8 bytes and back with PyCryptodome long_to_bytes."
pubDate: "2025-06-18"
slug: "cryptohack-bytes-and-big-integers"
category: "Crypto"
series: "cryptohack"
seriesOrder: 2
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "encoding", "rsa", "diffie-hellman"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — Bytes and Big Integers

Halloo **SuiiKawaii** dessu!! RSA, Diffie-Hellman, and ECC operate on **giant integers**, not text! Let us master `bytes_to_long` & `long_to_bytes`.

![Suisei](/assets/images/krypton/sui.gif)

## Task

Decode a 256-bit base-10 big integer back into its original ASCII flag string.

---

## A little bit of Theory

- Big-endian byte serialization treats a byte string `b"ABC"` as a base-256 number: `65 * 256^2 + 66 * 256 + 67`.
- Python's native `int.to_bytes()` or `Crypto.Util.number.long_to_bytes()` performs this conversion cleanly with zero manual math.

---

## Solution

```python
from Crypto.Util.number import long_to_bytes, bytes_to_long

n = 11515195063862318899931685488813747395775516287289682636499965282714637259206269
print(long_to_bytes(n).decode())

# Pure stdlib alternative (no pycryptodome needed):
print(n.to_bytes((n.bit_length() + 7) // 8, "big").decode())
```

---

## Troubleshooting & Defense

- Install PyCryptodome via `pip install pycryptodome` (avoid the abandoned legacy `pycrypto` package).

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
