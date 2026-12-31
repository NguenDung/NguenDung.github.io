---
title: "CryptoHack — Lattice Foundations: Gram-Schmidt, LLL & Shortest Vector (SVP)"
description: "Building intuition for lattice bases, Gaussian reduction in 2D, and why LLL solves hidden-number and subset-sum problems in CTF crypto."
pubDate: "2023-09-24"
slug: "cryptohack-lattices-lll-and-knapsack-basics"
category: "Crypto"
series: "cryptohack"
seriesOrder: 32
difficulty: "Advanced"
tags: ["cryptohack","crypto","lattices","modular-arithmetic","automation"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 9
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **CryptoHack — Lattice Foundations: Gram-Schmidt, LLL & Shortest Vector (SVP)**, focusing on **Lattice basis geometry, 2D Gaussian reduction, and LLL approximation bounds** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## 1. Overview & Security Context

Building intuition for lattice bases, Gaussian reduction in 2D, and why LLL solves hidden-number and subset-sum problems in CTF crypto.

### Root Cause & Core Principle
Many broken signature schemes (biased ECDSA nonces) and low-density knapsack cryptosystems reduce directly to finding a short vector via LLL.

| Field | Detail |
|---|---|
| **Core Focus** | Lattice basis geometry, 2D Gaussian reduction, and LLL approximation bounds |
| **Difficulty** | Advanced |
| **Category** | Crypto |
| **Tags** | `#cryptohack` · `#crypto` · `#lattices` · `#modular-arithmetic` · `#automation` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Minimal 2D Gaussian lattice basis reduction in pure Python
def gauss_2d(v1, v2):
    dot = lambda a, b: sum(x * y for x, y in zip(a, b))
    while True:
        if dot(v2, v2) < dot(v1, v1): v1, v2 = v2, v1
        m = round(dot(v1, v2) / dot(v1, v1))
        if m == 0: return v1, v2
        v2 = [b - m * a for a, b in zip(v1, v2)]
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Use deterministic RFC 6979 nonces (or Ed25519) so ECDSA nonce bias can never be exploited via LLL.
- **Action:** Stick to standardized NIST PQC parameters (ML-KEM / ML-DSA) rather than custom lattice parameters.
- **Action:** Verify basis dimensions and scaling weights carefully when solving CTF lattice challenges.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
