---
title: "CryptoHack — AES-GCM Nonce Reuse: GHASH Key Recovery (Forbidden Attack)"
description: "Why reusing a single 96-bit GCM nonce leaks both the CTR keystream XOR and the GHASH authentication key `H` in GF(2^128)."
pubDate: "2023-08-16"
slug: "cryptohack-aes-gcm-nonce-reuse-forbidden-attack"
category: "Crypto"
series: "cryptohack"
seriesOrder: 29
difficulty: "Advanced"
tags: ["cryptohack","crypto","aes","modular-arithmetic","automation"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **CryptoHack — AES-GCM Nonce Reuse: GHASH Key Recovery (Forbidden Attack)**, focusing on **AES-GCM polynomial MAC structure over GF(2^128) and catastrophic nonce-reuse impact** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## 1. Overview & Security Context

Why reusing a single 96-bit GCM nonce leaks both the CTR keystream XOR and the GHASH authentication key `H` in GF(2^128).

### Root Cause & Core Principle
Under identical `(key, nonce)`, two GCM tags share the same mask `E_K(J_0)`, allowing polynomial root-finding over GF(2^128) to recover `H` and forge arbitrary tags.

| Field | Detail |
|---|---|
| **Core Focus** | AES-GCM polynomial MAC structure over GF(2^128) and catastrophic nonce-reuse impact |
| **Difficulty** | Advanced |
| **Category** | Crypto |
| **Tags** | `#cryptohack` · `#crypto` · `#aes` · `#modular-arithmetic` · `#automation` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Always generate fresh 96-bit nonces with CSPRNG or switch to AES-GCM-SIV / XChaCha20-Poly1305
import os
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
nonce = os.urandom(12) # Rotate keys well before 2^32 random nonces (or use 192-bit XChaCha20)
ct = AESGCM(key).encrypt(nonce, plaintext, associated_data)
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Never reuse a `(key, nonce)` pair in AES-GCM or ChaCha20-Poly1305—rotate keys before birthday bounds.
- **Action:** Prefer XChaCha20-Poly1305 (192-bit nonce) or AES-GCM-SIV when stateless random nonces are required.
- **Action:** Never truncate GCM tags below 96–128 bits.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
