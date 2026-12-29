---
title: "CTF Field Lab — Comparing AES Modes: ECB, CBC, CTR & GCM"
description: "Practical cryptography field comparison of AES block & stream modes: nonce reuse risks, padding errors, and why AEAD (AES-GCM / ChaCha20-Poly1305) is the modern standard."
pubDate: "2026-07-10"
slug: "ctf-lab-aes-aead-modes-compared"
category: "Crypto"
series: "ctf-labs"
seriesOrder: 15
difficulty: "Intermediate"
tags: ["ctf-labs", "crypto", "aes", "xor"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 4
---

# CTF Field Lab — Comparing AES Modes: ECB, CBC, CTR & GCM

Halloo **SuiiKawaii** dessu!! Wrapping up our **CTF Field Labs** with a clean side-by-side reference of **AES modes of operation** — indispensable for both Crypto CTFs and AppSec code reviews!

![Suisei](/assets/images/picoctf/suisei-9.gif)

## Task

Compare confidentiality, integrity, and classic implementation pitfalls across ECB, CBC, CTR, and GCM.

---

## A little bit of Theory

| Mode | Integrity Tag? | Classic Pitfall |
|---|---|---|
| **ECB** | No | Identical plaintext blocks leak identical ciphertext blocks |
| **CBC** | No | Malleable without MAC; padding-oracle leakage if decrypt errors differ |
| **CTR** | No | Nonce reuse reduces ciphertext XOR directly to `P1 ⊕ P2` |
| **GCM (AEAD)** | **Yes (GHASH)** | Secure & fast — just **never** reuse a `(key, 96-bit nonce)` pair! |

---

## Solution

```python
from Crypto.Cipher import AES
import os

# Modern best-practice Authenticated Encryption (AES-256-GCM):
key = os.urandom(32)
nonce = os.urandom(12)  # Fresh random 96-bit nonce per encryption!
cipher = AES.new(key, AES.MODE_GCM, nonce=nonce)
ciphertext, tag = cipher.encrypt_and_digest(b"Still Still Stellar!")

# Decrypt & verify integrity tag strictly:
dec = AES.new(key, AES.MODE_GCM, nonce=nonce)
plaintext = dec.decrypt_and_verify(ciphertext, tag)
print(plaintext.decode())
```

---

## Troubleshooting & Defense

- Whenever reviewing application code that uses raw `AES-CBC` or `AES-ECB` without HMAC/AEAD, recommend upgrading to **AES-256-GCM** or **ChaCha20-Poly1305**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
