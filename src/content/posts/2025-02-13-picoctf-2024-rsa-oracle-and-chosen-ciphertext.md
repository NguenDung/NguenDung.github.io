---
title: "picoCTF 2024 — RSA Oracle: Multiplicative Homomorphism & OAEP Padding"
description: "Why textbook unpadded RSA decryption oracles leak plaintexts via `c * 2^e mod n` blinding and how RSA-OAEP eliminates malleability."
pubDate: "2025-02-13"
slug: "picoctf-2024-rsa-oracle-and-chosen-ciphertext"
category: "Crypto"
series: "picoctf"
seriesOrder: 97
difficulty: "Intermediate"
tags: ["picoctf","crypto","rsa","modular-arithmetic","automation"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2024 — RSA Oracle: Multiplicative Homomorphism & OAEP Padding**, focusing on **Textbook RSA multiplicative malleability and IND-CCA2 protection via RSA-OAEP** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## 1. Overview & Security Context

Why textbook unpadded RSA decryption oracles leak plaintexts via `c * 2^e mod n` blinding and how RSA-OAEP eliminates malleability.

### Root Cause & Core Principle
Because `Dec(c1 * c2) = Dec(c1) * Dec(c2) mod n`, an unpadded decryption oracle that blocks direct decryption of `c` still leaks `m` when queried with `c * 2^e mod n`.

| Field | Detail |
|---|---|
| **Core Focus** | Textbook RSA multiplicative malleability and IND-CCA2 protection via RSA-OAEP |
| **Difficulty** | Intermediate |
| **Category** | Crypto |
| **Tags** | `#picoctf` · `#crypto` · `#rsa` · `#modular-arithmetic` · `#automation` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Demonstrate textbook RSA homomorphism safely in a local math test
c_blinded = (c * pow(2, e, n)) % n
# Dec(c_blinded) == (2 * m) % n  -->  m == (m_blinded * pow(2, -1, n)) % n
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Never deploy textbook RSA without OAEP padding (encryption) or PSS padding (signatures).
- **Action:** Never expose raw decryption oracles or distinct padding-error messages to untrusted callers.
- **Action:** Prefer modern hybrid KEM + AEAD constructions over raw RSA encryption.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
