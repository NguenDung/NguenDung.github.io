---
title: "CryptoHack — Repeating-Key XOR Crib Attack"
description: "CryptoHack XOR walkthrough for You Either Know, XOR You Don't: recovering a multi-byte repeating XOR key from the known crypto{ prefix."
pubDate: "2025-08-04"
slug: "cryptohack-you-either-know-xor-you-dont"
category: "Crypto"
series: "cryptohack"
seriesOrder: 5
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "xor", "automation"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — Repeating-Key XOR Crib Attack

Halloo **SuiiKawaii** dessu!! What if the XOR key is a multi-byte word instead of 1 byte? Known-plaintext cribbing STILL melts it! Let us solve **You Either Know, XOR You Don't**.

![Suisei](/assets/images/picoctf/suisei-3.gif)

## Task

Recover the secret repeating XOR key and decrypt the given hex ciphertext.

---

## A little bit of Theory

- XORing the first 7 bytes of ciphertext with the known prefix `b"crypto{"` yields the first 7 bytes of the key: `b"myXORke"` — clearly `"myXORkey"` (8 bytes)!

---

## Solution

```python
ct = bytes.fromhex("0e0b213f26041e480b26217f27342e175d0e070a3c5b103e2526217f27342e175d0e077e263451150104")
partial_key = bytes(c ^ p for c, p in zip(ct, b"crypto{"))
print("Partial key:", partial_key)  # b'myXORke'

full_key = b"myXORkey"
pt = bytes(ct[i] ^ full_key[i % len(full_key)] for i in range(len(ct)))
print(pt.decode())
```

---

## Troubleshooting & Defense

- Notice the final byte `}` also verifies the 8th key character mathematically if you ever need confirmation!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
