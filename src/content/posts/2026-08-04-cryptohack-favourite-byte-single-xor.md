---
title: "CryptoHack — Favourite Byte (Single-Byte XOR)"
description: "CryptoHack XOR walkthrough: brute-forcing all 256 single-byte XOR keys and scoring printable ASCII / known crib prefixes."
pubDate: "2025-07-21"
slug: "cryptohack-favourite-byte-single-xor"
category: "Crypto"
series: "cryptohack"
seriesOrder: 4
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "xor", "automation"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — Favourite Byte (Single-Byte XOR)

Halloo **SuiiKawaii** dessu!! A single-byte XOR key only has **256 possibilities** (`0x00..0xFF`) — let us crack **Favourite Byte** in 5 lines of Python!

![Suisei](/assets/images/picoctf/suisei-2.gif)

## Task

Decrypt a hex ciphertext XORed with a single unknown byte.

---

## A little bit of Theory

- Even better than brute-forcing 256 keys: since we know the flag starts with `b"crypto{"`, `key = ct[0] ^ ord("c")` solves it in **O(1)**!

---

## Solution

```python
ct = bytes.fromhex("73626960647f6b206821204f21254f7d694f7624662065622127234f726927756d")

# Direct crib attack using known first byte 'c':
key = ct[0] ^ ord("c")
print(f"Key=0x{key:02x}:", bytes(b ^ key for b in ct).decode())
```

---

## Troubleshooting & Defense

- Known-plaintext cribs (`crypto{`, `picoCTF{`, `HTTP/1.1`) turn single-byte and repeating-key XOR from guesswork into instant math!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
