---
title: "CryptoHack — Anomalous Elliptic Curves (`#E(Fp) == p`) & Standard Curves"
description: "Why choosing a custom curve whose group order equals the field prime `p` makes ECDLP solvable in linear time via p-adic lifting (Smart’s attack)."
pubDate: "2023-10-19"
slug: "cryptohack-ecc-smarts-attack-anomalous-curves"
category: "Crypto"
series: "cryptohack"
seriesOrder: 34
difficulty: "Advanced"
tags: ["cryptohack","crypto","ecc","modular-arithmetic","automation"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **CryptoHack — Anomalous Elliptic Curves (`#E(Fp) == p`) & Standard Curves**, focusing on **Recognizing anomalous curves (`trace = 1`) and insisting on vetted standard curves** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## 1. Overview & Security Context

Why choosing a custom curve whose group order equals the field prime `p` makes ECDLP solvable in linear time via p-adic lifting (Smart’s attack).

### Root Cause & Core Principle
Custom curves generated without checking trace `t = p + 1 - #E(Fp) != 1` collapse ECDLP into simple additive arithmetic modulo `p`.

| Field | Detail |
|---|---|
| **Core Focus** | Recognizing anomalous curves (`trace = 1`) and insisting on vetted standard curves |
| **Difficulty** | Advanced |
| **Category** | Crypto |
| **Tags** | `#cryptohack` · `#crypto` · `#ecc` · `#modular-arithmetic` · `#automation` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Check curve order sanity: anomalous curves have trace == 1 (i.e. order == p)
def is_anomalous(order: int, p: int) -> bool:
    return order == p  # Vulnerable to Smart's O(log p) p-adic lift attack!
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Never invent custom elliptic curves—use vetted curves (Curve25519, NIST P-256, P-384).
- **Action:** Verify curve order primality, embedding degree, and non-anomalous trace when auditing custom protocols.
- **Action:** Reject arbitrary caller-supplied curve parameters in TLS/SSH handshakes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
