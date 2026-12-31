---
title: "pwnable.kr — random: Unseeded rand() Determinism vs getrandom()"
description: "Why libc rand() defaults to seed 1 and why security code must use CSPRNGs — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-05-24"
slug: "pwnable-random-unseeded-prng-and-csprng"
category: "Crypto"
series: "pwnable"
seriesOrder: 6
difficulty: "Beginner"
tags: ["pwnable", "crypto", "prng-hashing", "pwn"]
officialUrl: "https://pwnable.kr/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **pwnable.kr — random: Unseeded rand() Determinism vs getrandom()**, focusing on **Why libc rand() defaults to seed 1 and why security code must use CSPRNGs** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/crypto/sui.gif)

---

## 1. Overview & Security Context

Why libc rand() defaults to seed 1 and why security code must use CSPRNGs — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Crypto** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Why libc rand() defaults to seed 1 and why security code must use CSPRNGs |
| **Difficulty** | Beginner |
| **Category** | Crypto |
| **Tags** | `#pwnable` · `#crypto` · `#prng-hashing` · `#pwn` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Modern authenticated encryption (AES-256-GCM) with CSPRNG nonce & AAD binding
import os
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

key = AESGCM.generate_key(bit_length=256)
nonce = os.urandom(12)  # Never reuse a (key, nonce) pair
aad = b"context=v1;tenant=starlight"
ct = AESGCM(key).encrypt(nonce, b"integrity-protected payload", aad)
pt = AESGCM(key).decrypt(nonce, ct, aad)
assert pt == b"integrity-protected payload"
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, binaries, or cloud events cross into privileged logic.
2. **Verify reproducibly:** Script deterministic verification checks so fixes remain testable in CI and post-patch audits.
3. **Harden structurally:** Replace brittle blocklists with architecture-level guarantees (strict schemas, AEAD, least privilege, and modern compiler mitigations).

---

## 3. Defensive Checklist

- **Action:** Replace legacy/unauthenticated constructions (ECB, raw CBC, MD5/SHA-1, textbook RSA) with AEAD & OAEP.
- **Action:** Generate every key, salt, IV, and nonce exclusively from an OS CSPRNG (`os.urandom` / `getrandom`).
- **Action:** Verify standardized parameters (X25519, Ed25519, RFC 7919 groups, NIST ML-KEM) and constant-time comparisons.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
