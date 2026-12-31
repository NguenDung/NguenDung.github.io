---
title: "CryptoHack — Hash Length Extension (`H(key || msg)`) vs HMAC & SHA-3"
description: "Why naive `SHA256(secret || data)` tokens are forgeable without knowing `secret`, and how HMAC or sponge-based SHA-3/BLAKE3 prevent it."
pubDate: "2023-11-02"
slug: "cryptohack-hash-length-extension-and-sha3"
category: "Crypto"
series: "cryptohack"
seriesOrder: 35
difficulty: "Intermediate"
tags: ["cryptohack","crypto","prng-hashing","encoding","web"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **CryptoHack — Hash Length Extension (`H(key || msg)`) vs HMAC & SHA-3**, focusing on **Merkle–Damgård internal state continuation vs HMAC double-hash construction** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Overview & Security Context

Why naive `SHA256(secret || data)` tokens are forgeable without knowing `secret`, and how HMAC or sponge-based SHA-3/BLAKE3 prevent it.

### Root Cause & Core Principle
SHA-256 outputs its final chaining state directly; knowing `len(secret)` lets an attacker append padding + extra parameters and continue hashing from that digest.

| Field | Detail |
|---|---|
| **Core Focus** | Merkle–Damgård internal state continuation vs HMAC double-hash construction |
| **Difficulty** | Intermediate |
| **Category** | Crypto |
| **Tags** | `#cryptohack` · `#crypto` · `#prng-hashing` · `#encoding` · `#web` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Never authenticate with sha256(secret + msg); always use HMAC or BLAKE2s keyed mode
import hmac, hashlib
mac = hmac.new(secret_key, message, hashlib.sha256).hexdigest()
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Replace every `H(secret || msg)` signature with `HMAC-SHA256` or keyed `BLAKE2`/`BLAKE3`.
- **Action:** Remember SHA-3 (Keccak sponge) is immune to length extension, yet HMAC/KMAC remains best practice for keyed MACs.
- **Action:** Verify MACs with constant-time comparison and authenticate all structured fields unambiguously.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
