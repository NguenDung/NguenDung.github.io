---
title: "CryptoHack — CBC-MAC Forgeries: Variable-Length Messages & CMAC Defense"
description: "Why raw CBC-MAC fails on variable-length messages or attacker-controlled IVs, and why HMAC-SHA256 / AES-CMAC should always be used."
pubDate: "2023-08-27"
slug: "cryptohack-aes-cbc-mac-length-extension-forgeries"
category: "Crypto"
series: "cryptohack"
seriesOrder: 30
difficulty: "Intermediate"
tags: ["cryptohack","crypto","aes","xor","prng-hashing"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **CryptoHack — CBC-MAC Forgeries: Variable-Length Messages & CMAC Defense**, focusing on **CBC-MAC block-chaining forgery math vs standardized HMAC/CMAC authentication** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Overview & Security Context

Why raw CBC-MAC fails on variable-length messages or attacker-controlled IVs, and why HMAC-SHA256 / AES-CMAC should always be used.

### Root Cause & Core Principle
Given tags `t1 = MAC(m1)` and `t2 = MAC(m2)` with zero IV, `MAC(m1 || (m2 XOR t1))` equals `t2`, forging valid tags for unauthenticated concatenated messages.

| Field | Detail |
|---|---|
| **Core Focus** | CBC-MAC block-chaining forgery math vs standardized HMAC/CMAC authentication |
| **Difficulty** | Intermediate |
| **Category** | Crypto |
| **Tags** | `#cryptohack` · `#crypto` · `#aes` · `#xor` · `#prng-hashing` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Use standardized HMAC-SHA256 with constant-time comparison instead of custom CBC-MAC
import hmac, hashlib
tag = hmac.new(secret_key, message, hashlib.sha256).digest()
assert hmac.compare_digest(tag, received_tag)
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Use HMAC-SHA256, Poly1305, or AES-CMAC—never roll custom CBC-MAC over variable-length messages.
- **Action:** Never reuse the same key for both CBC encryption and CBC-MAC.
- **Action:** Always verify MAC tags in constant time (`hmac.compare_digest`).

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
