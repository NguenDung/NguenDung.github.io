---
title: "picoCTF 2021 — Easy Peasy"
description: "Stream cipher walkthrough for picoCTF 2021 Easy Peasy: understanding one-time pad key-wrap reuse when a 50,000-byte key buffer loops back to index 0."
pubDate: "2026-05-08"
slug: "picoctf-2021-easy-peasy"
category: "Crypto"
series: "picoctf"
seriesOrder: 34
difficulty: "Intermediate"
tags: ["picoctf", "crypto", "xor", "sockets", "automation", "pwntools", "aes"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2021 — Easy Peasy

Halloo **SuiiKawaii** dessu!! Why is it called a **One-Time** Pad? Because reusing the key **even once** breaks everything! Let us analyze **picoCTF 2021 — Easy Peasy**.

![Suisei](/assets/images/krypton/sui.gif)

## Task

A remote service (`otp.py`) encrypts the 32-byte flag with the first 32 bytes of a 50,000-byte key file, then lets you encrypt arbitrary inputs — wrapping the key pointer modulo `50000`.

---

## A little bit of Theory

- A One-Time Pad computes `C = P ⊕ K`. If you send `50000 - 32 = 49968` padding bytes, the key offset wraps right back to `0`!
- Encrypting 32 known zero bytes (`"\x00" * 32`) at offset `0` returns `0 ⊕ K = K` directly.
- XORing the recovered `K` with the encrypted flag yields `P = C_flag ⊕ K`.

---

## Solution

```python
from pwn import remote, xor

KEY_LEN = 50000
io = remote("mercury.picoctf.net", 11188)
io.recvuntil(b"This is the encrypted flag!\n")
enc_flag = bytes.fromhex(io.recvline().strip().decode())

# Step 1: Advance key offset until it wraps around to 0
pad = KEY_LEN - len(enc_flag)
io.sendlineafter(b"encrypt? ", b"A" * pad)
io.recvuntil(b"Here ya go!\n")
io.recvline()

# Step 2: Encrypt known plaintext (all A's) using the exact same key bytes
known = b"A" * len(enc_flag)
io.sendlineafter(b"encrypt? ", known)
io.recvuntil(b"Here ya go!\n")
enc_known = bytes.fromhex(io.recvline().strip().decode())

# Step 3: Recover keystream & decrypt flag
keystream = xor(enc_known, known)
flag = xor(enc_flag, keystream)
print("picoCTF{" + flag.decode() + "}")
```

---

## Troubleshooting & Defense

- Never reuse a stream cipher key/nonce (same principle breaks AES-CTR and ChaCha20 if a nonce is ever repeated!).

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
