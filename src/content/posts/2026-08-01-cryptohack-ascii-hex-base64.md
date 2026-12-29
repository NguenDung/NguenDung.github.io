---
title: "CryptoHack — ASCII, Hex & Base64 Pipelines"
description: "CryptoHack General walkthrough: converting between integer arrays, hex strings, raw bytes, and Base64 cleanly using Python 3 standard library."
pubDate: "2025-06-05"
slug: "cryptohack-ascii-hex-base64"
category: "Crypto"
series: "cryptohack"
seriesOrder: 1
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "encoding", "automation"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — ASCII, Hex & Base64 Pipelines

Halloo **SuiiKawaii** dessu!! Welcome to our **CryptoHack** applied cryptography track! First up: rock-solid Python byte conversions (**ASCII, Hex & Base64**).

![Suisei](/assets/images/crypto/sui.gif)

## Task

Convert ASCII ordinal lists, hexadecimal strings, and raw bytes into Base64 cleanly using Python.

---

## A little bit of Theory

- In Python 3, **never mix `str` and `bytes`** carelessly: encode/decode explicitly via `bytes.fromhex()`, `.hex()`, and `base64.b64encode()`.
- Every CryptoHack challenge builds on clean `bytes ↔ int` conversions.

---

## Solution

```python
import base64

# 1. ASCII ordinals -> string
ords = [99, 114, 121, 112, 116, 111, 123, 65, 83, 67, 73, 73, 125]
print("ASCII:", "".join(chr(x) for x in ords))

# 2. Hex -> bytes -> Base64
hex_str = "72bca9b68fc16ac7beeb8f849dca1d8a783e8acf9679bf9269f7bf"
raw = bytes.fromhex(hex_str)
print("Base64:", base64.b64encode(raw).decode())
```

---

## Troubleshooting & Defense

- Remember: Base64 encodes **raw bytes**, NOT the ASCII characters of a hex string! Always call `bytes.fromhex()` first.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
