---
title: "Modern Cryptography Pitfalls for Developers & CTF Players"
description: "Why strong ciphers fail in practice: ECB leakage, nonce reuse in AES-GCM/CTR, unauthenticated CBC, small-exponent RSA mistakes, and safe cryptographic defaults."
pubDate: "2026-10-04"
slug: "modern-cryptography-pitfalls-developers-ctf"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "crypto", "aes", "rsa", "diffie-hellman", "ecc"]
featured: false
comments: true
readingTime: 11
---

Hello again — **SuiiKawaii** here! 👋✨ In real software (and almost every CTF crypto challenge), **nobody breaks AES-256 or RSA-4096 by brute force**. Systems break because developers misuse modes, reuse nonces, skip authentication tags, or roll weak randomness. Let's map the biggest pitfalls side-by-side with rock-solid modern defaults.

![Suisei Sparkle](/assets/images/picoctf/suisei-6.gif)

---

## 🎬 Reference Talks: Public-Key & Elliptic Curve Foundations

<div class="embed-16x9">
  <iframe src="https://www.youtube.com/embed/GSIDS_lvRv4"
          title="Public Key Cryptography — Computerphile"
          allowfullscreen loading="lazy"></iframe>
</div>

<div class="embed-16x9">
  <iframe src="https://www.youtube.com/embed/NF1pwjL9-DE"
          title="Elliptic Curves — Computerphile"
          allowfullscreen loading="lazy"></iframe>
</div>

---

## 1. The Top 6 Implementation Pitfalls

| Pitfall | What Goes Wrong | Safe Production Standard |
|---|---|---|
| **AES-ECB Mode** | Identical plaintext blocks yield identical ciphertext blocks, leaking structure & enabling block replay. | Use **AEAD** (`AES-256-GCM` or `ChaCha20-Poly1305`). |
| **Nonce Reuse in CTR / GCM** | XORing two ciphertexts cancels the keystream (`C1 ⊕ C2 = P1 ⊕ P2`) and breaks GCM authentication keys. | Generate a fresh CSPRNG nonce per message (or use `XChaCha20-Poly1305` with 192-bit nonces). |
| **Unauthenticated Encryption (CBC without MAC)** | Bit-flipping and padding-oracle attacks let attackers forge or decrypt messages. | Never encrypt without integrity — prefer AEAD or strict Encrypt-then-MAC (`HMAC-SHA256`). |
| **Textbook (Unpadded) RSA** | Deterministic encryption, small-exponent cube roots (`m^3 < n`), and malleability. | Use **OAEP** for encryption and **PSS** for signatures — or modernize to **Ed25519 / X25519**. |
| **Weak PRNG (`random`, `Math.random`)** | Predictable session tokens, reset codes, or ECDSA nonces (`k`). | Always use OS entropy (`secrets` in Python, `crypto.randomBytes` in Node, `getrandom` on Linux). |
| **Non-Constant-Time Comparisons (`==`)** | Byte-by-byte short-circuiting leaks HMAC tags over repeated timing measurements. | Always compare digests with `hmac.compare_digest()` / `crypto.timingSafeEqual()`. |

---

## 2. Clean Python AEAD Reference (`cryptography`)

```python
import os
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

def encrypt_message(key: bytes, plaintext: bytes, aad: bytes = b"") -> bytes:
    nonce = os.urandom(12)  # 96-bit fresh CSPRNG nonce per message
    ciphertext = AESGCM(key).encrypt(nonce, plaintext, aad)
    return nonce + ciphertext

def decrypt_message(key: bytes, blob: bytes, aad: bytes = b"") -> bytes:
    nonce, ciphertext = blob[:12], blob[12:]
    return AESGCM(key).decrypt(nonce, ciphertext, aad)
```

---

### Thanks for reading!

Rule #1 of applied crypto: **use boring, high-level, authenticated primitives** — and when playing CTFs, always check the *mode, nonce, padding, and randomness* first!

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
