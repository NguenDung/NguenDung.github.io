---
title: "picoCTF — Textbook RSA Homomorphism & Why OAEP Padding Is Mandatory"
description: "Explaining the multiplicative homomorphism property of unpadded textbook RSA and how OAEP / PSS randomized padding eliminates structural malleability."
pubDate: "2023-07-07"
slug: "picoctf-2024-rsa-oracle-concepts"
category: "Crypto"
series: "picoctf"
seriesOrder: 87
difficulty: "Intermediate"
tags: ["picoctf", "crypto", "rsa", "modular-arithmetic", "ctf", "aes", "ecc"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **picoCTF — Textbook RSA Homomorphism & Why OAEP Padding Is Mandatory**, breaking down **Textbook RSA malleability (E(m1)*E(m2) = E(m1*m2) mod N) and OAEP defense** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Overview & Technical Context

Explaining the multiplicative homomorphism property of unpadded textbook RSA and how OAEP / PSS randomized padding eliminates structural malleability.

### Root Cause & Security Principle
Without randomized OAEP padding, raw RSA encryption is deterministic and algebraically malleable under multiplication modulo N.

| Field | Detail |
|---|---|
| **Core Focus** | Textbook RSA malleability (E(m1)*E(m2) = E(m1*m2) mod N) and OAEP defense |
| **Difficulty** | Intermediate |
| **Tags** | `#picoctf` · `#crypto` · `#rsa` · `#modular-arithmetic` · `#ctf` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```python
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives import hashes

# Always wrap RSA encryption with OAEP + SHA-256 (never textbook pow(m, e, n))
oaep = padding.OAEP(
    mgf=padding.MGF1(algorithm=hashes.SHA256()),
    algorithm=hashes.SHA256(),
    label=None,
)
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Never deploy raw/textbook RSA or legacy PKCS#1 v1.5 encryption.
- **Action:** Use RSA-OAEP (SHA-256) or hybrid KEM + AEAD (X25519 + AES-GCM) for modern systems.
- **Action:** Use RSA-PSS or Ed25519 for digital signatures.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
