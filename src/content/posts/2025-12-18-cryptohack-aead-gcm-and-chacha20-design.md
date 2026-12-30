---
title: "CryptoHack — Modern AEAD Deep Dive: AES-GCM, Nonce Discipline & ChaCha20-Poly1305"
description: "Comparing AES-GCM and ChaCha20-Poly1305 internals, GHASH authentication tags, 96-bit nonce uniqueness rules, and XChaCha20 for random nonces."
pubDate: "2025-12-18"
slug: "cryptohack-aead-gcm-and-chacha20-design"
category: "Crypto"
series: "cryptohack"
seriesOrder: 28
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "aes", "xor", "prng-hashing"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **CryptoHack — Modern AEAD Deep Dive: AES-GCM, Nonce Discipline & ChaCha20-Poly1305**, breaking down **AEAD Associated Data (AAD), GHASH sensitivity, and nonce-misuse resistance** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Overview & Technical Context

Comparing AES-GCM and ChaCha20-Poly1305 internals, GHASH authentication tags, 96-bit nonce uniqueness rules, and XChaCha20 for random nonces.

### Root Cause & Security Principle
Reusing a 96-bit nonce under the same AES-GCM key leaks the XOR of plaintexts AND recovers the GHASH authentication key H.

| Field | Detail |
|---|---|
| **Core Focus** | AEAD Associated Data (AAD), GHASH sensitivity, and nonce-misuse resistance |
| **Difficulty** | Intermediate |
| **Tags** | `#cryptohack` · `#crypto` · `#aes` · `#xor` · `#prng-hashing` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```python
from cryptography.hazmat.primitives.ciphers.aead import ChaCha20Poly1305
import os

key = ChaCha20Poly1305.generate_key()
nonce = os.urandom(12)  # Never reuse a (key, nonce) pair!
aad = b"tenant=42;v=1"
ciphertext = ChaCha20Poly1305(key).encrypt(nonce, b"secret record", aad)
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Always bind protocol headers, tenant IDs, and versions into Associated Data (AAD).
- **Action:** Use counters or 192-bit XChaCha20-Poly1305 when generating random nonces at high message volumes.
- **Action:** Rotate symmetric keys well before reaching 2^32 random GCM encryptions.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
