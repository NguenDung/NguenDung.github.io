---
title: "picoCTF 2025 — Even RSA Can Be Broken: Batch GCD & Entropy Auditing"
description: "Checking RSA prime independence using Euclid GCD and hardware entropy sources — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-05-16"
slug: "picoctf-2025-even-rsa-can-be-broken-shared-primes"
category: "Crypto"
series: "picoctf"
seriesOrder: 122
difficulty: "Intermediate"
tags: ["picoctf", "crypto", "rsa", "modular-arithmetic"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2025 — Even RSA Can Be Broken: Batch GCD & Entropy Auditing**, focusing on **Checking RSA prime independence using Euclid GCD and hardware entropy sources** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## 1. Overview & Security Context

Checking RSA prime independence using Euclid GCD and hardware entropy sources — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Crypto** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Checking RSA prime independence using Euclid GCD and hardware entropy sources |
| **Difficulty** | Intermediate |
| **Category** | Crypto |
| **Tags** | `#picoctf` · `#crypto` · `#rsa` · `#modular-arithmetic` |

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

![Otsumachi](/assets/images/advice/cinema.gif)
