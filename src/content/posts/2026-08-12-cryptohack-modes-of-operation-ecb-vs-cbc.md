---
title: "CryptoHack — AES Modes of Operation (ECB vs CBC)"
description: "CryptoHack Symmetric walkthrough: comparing stateless AES-ECB block determinism against chained AES-CBC encryption and IV design."
pubDate: "2025-11-20"
slug: "cryptohack-modes-of-operation-ecb-vs-cbc"
category: "Crypto"
series: "cryptohack"
seriesOrder: 12
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "aes", "web"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — AES Modes of Operation (ECB vs CBC)

Halloo **SuiiKawaii** dessu!! Even with unbreakable AES-128/256, choosing the **wrong block cipher mode** leaks plaintext structure! Let us compare ECB vs CBC.

![Suisei](/assets/images/wsl/hi.gif)

## Task

Analyze why identical 16-byte plaintext blocks produce identical ciphertext blocks in ECB mode and how CBC chains blocks via an IV.

---

## A little bit of Theory

- **ECB (Electronic Codebook):** Encrypts each 16-byte block independently (`C_i = E_K(P_i)`). Identical plaintext blocks → identical ciphertext blocks (famous "ECB Penguin" leak!).
- **CBC (Cipher Block Chaining):** XORs each plaintext block with the previous ciphertext block (`C_i = E_K(P_i ⊕ C_{i-1})`), seeded with a random 16-byte IV (`C_0 = IV`).

---

## Solution

```python
from Crypto.Cipher import AES
from Crypto.Util.Padding import pad, unpad
import os

key = os.urandom(16)
iv = os.urandom(16)
msg = b"SUISEI_STELLAR!!" * 2  # Two identical 16-byte blocks

ct_ecb = AES.new(key, AES.MODE_ECB).encrypt(pad(msg, 16))
print("ECB block0 == block1:", ct_ecb[:16] == ct_ecb[16:32])  # True! Pattern leaked!

ct_cbc = AES.new(key, AES.MODE_CBC, iv).encrypt(pad(msg, 16))
print("CBC block0 == block1:", ct_cbc[:16] == ct_cbc[16:32])  # False! Randomized!
```

---

## Troubleshooting & Defense

- In modern apps, skip bare ECB and CBC altogether — default to **Authenticated Encryption (AEAD)** such as **AES-GCM** or **ChaCha20-Poly1305**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
