---
title: "CryptoHack — AES Structure: Matrices, SubBytes & ShiftRows"
description: "CryptoHack Symmetric Cryptography notes: understanding how AES maps 16-byte blocks into 4x4 state matrices, SubBytes S-Box lookups, and ShiftRows."
pubDate: "2025-11-05"
slug: "cryptohack-aes-keyed-permutations-and-sbox"
category: "Crypto"
series: "cryptohack"
seriesOrder: 11
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "aes", "automation", "xor"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — AES Structure: Matrices, SubBytes & ShiftRows

Halloo **SuiiKawaii** dessu!! Time to peek inside **AES (Rijndael)**! CryptoHack's Symmetric starter drills each AES round transformation cleanly in Python.

![Suisei](/assets/images/picoctf/suisei-9.gif)

## Task

Implement `bytes2matrix`, `matrix2bytes`, `add_round_key`, and `inv_shift_rows` on a 4×4 AES state matrix.

---

## A little bit of Theory

- AES operates on a **16-byte (128-bit) block** arranged as a 4×4 column-major state matrix.
- Each round applies 4 invertible steps: **SubBytes** (non-linear S-Box lookup), **ShiftRows** (cyclic row shifts), **MixColumns** (GF(2⁸) matrix multiply), and **AddRoundKey** (XOR with round subkey).

---

## Solution

```python
def bytes2matrix(text: bytes):
    return [list(text[i:i+4]) for i in range(0, len(text), 4)]

def matrix2bytes(matrix) -> bytes:
    return bytes(sum(matrix, []))

def add_round_key(s, k):
    return [[s[i][j] ^ k[i][j] for j in range(4)] for i in range(4)]

def inv_shift_rows(s):
    s[0][1], s[1][1], s[2][1], s[3][1] = s[3][1], s[0][1], s[1][1], s[2][1]
    s[0][2], s[1][2], s[2][2], s[3][2] = s[2][2], s[3][2], s[0][2], s[1][2]
    s[0][3], s[1][3], s[2][3], s[3][3] = s[1][3], s[2][3], s[3][3], s[0][3]
```

---

## Troubleshooting & Defense

- Understanding AES block mechanics is what makes modes-of-operation flaws (ECB block leakage, CBC bit-flipping, CTR nonce reuse) crystal clear!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
