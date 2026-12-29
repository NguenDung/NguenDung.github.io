---
title: "CryptoHack — CBC Bit-Flipping & Flipping Cookie"
description: "Why unauthenticated AES-CBC is malleable: how modifying bytes in the IV cleanly flips target bytes in the first decrypted plaintext block."
pubDate: "2025-09-14"
slug: "cryptohack-cbc-flipping-cookie"
category: "Crypto"
series: "cryptohack"
seriesOrder: 19
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "aes", "xor", "cookies-sessions"]
officialUrl: "https://cryptohack.org/challenges/aes/"
comments: true
readingTime: 5
---

Halloo **SuiiKawaii** dessu!! ✨ **Flipping Cookie** shows that **encryption alone does NOT guarantee integrity**!

![Suisei Focus](/assets/images/picoctf/suisei-4.gif)

## The CBC Decryption Equation
In AES-CBC mode, the first plaintext block is computed as:
$$P_0 = D_K(C_0) \oplus IV$$

If the client sends both `IV` and `C_0` back to the server without a MAC/signature, flipping `IV' = IV ⊕ P_0 ⊕ P_target` causes the server to decrypt `P_target` (e.g. changing `admin=False;` into `admin=True; `) **without ever knowing the AES key `K`**!

```python
def forge_iv(iv: bytes, orig_block: bytes, target_block: bytes) -> bytes:
    return bytes(a ^ b ^ c for a, b, c in zip(iv, orig_block, target_block))
```

## Fix
Always authenticate ciphertext + IV using **AEAD (`AES-GCM`)** or **Encrypt-then-MAC (`HMAC-SHA256`)** before decrypting any cookie!

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
