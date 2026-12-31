---
title: "CryptoHack — ECDSA Nonce Reuse: Recovering the Private Key & RFC 6979"
description: "Deriving the exact modular equation that leaks an ECDSA private key `d` from two signatures sharing nonce `k`, and fixing it with RFC 6979."
pubDate: "2023-11-13"
slug: "cryptohack-ecdsa-nonce-reuse-key-recovery"
category: "Crypto"
series: "cryptohack"
seriesOrder: 36
difficulty: "Intermediate"
tags: ["cryptohack","crypto","ecc","modular-arithmetic","prng-hashing"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **CryptoHack — ECDSA Nonce Reuse: Recovering the Private Key & RFC 6979**, focusing on **ECDSA `k` reuse algebra and deterministic RFC 6979 / Ed25519 signing** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## 1. Overview & Security Context

Deriving the exact modular equation that leaks an ECDSA private key `d` from two signatures sharing nonce `k`, and fixing it with RFC 6979.

### Root Cause & Core Principle
Two ECDSA signatures with identical `r` (same nonce `k`) yield `k = (z1 - z2) / (s1 - s2) mod n`, immediately exposing the long-term signing key `d`.

| Field | Detail |
|---|---|
| **Core Focus** | ECDSA `k` reuse algebra and deterministic RFC 6979 / Ed25519 signing |
| **Difficulty** | Intermediate |
| **Category** | Crypto |
| **Tags** | `#cryptohack` · `#crypto` · `#ecc` · `#modular-arithmetic` · `#prng-hashing` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Recover private key d in a local CTF check when two ECDSA signatures share r
k = ((z1 - z2) * pow(s1 - s2, -1, n)) % n
d = ((s1 * k - z1) * pow(r, -1, n)) % n
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Always use deterministic RFC 6979 ECDSA or Ed25519 (which derives nonces deterministically from the key + message).
- **Action:** Never draw signing nonces from weak or unseeded PRNGs in embedded/VM environments.
- **Action:** Rotate signing keys immediately if any duplicate `r` value is ever observed.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
