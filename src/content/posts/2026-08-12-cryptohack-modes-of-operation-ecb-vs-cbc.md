---
title: "CryptoHack — AES Modes of Operation (ECB vs CBC)"
description: "CryptoHack Symmetric walkthrough: comparing stateless AES-ECB block determinism against chained AES-CBC encryption and IV design."
pubDate: "2026-01-07"
slug: "cryptohack-modes-of-operation-ecb-vs-cbc"
category: "Crypto"
series: "cryptohack"
seriesOrder: 6
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "aes", "web"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 4
---

# CryptoHack — AES Modes of Operation (ECB vs CBC)

Halloo **SuiiKawaii** dessu!! Having a mathematically unbroken 128-bit or 256-bit block cipher like AES does not guarantee confidentiality if you wire the blocks together incorrectly. In CryptoHack's **Symmetric Ciphers** track, comparing **ECB** and **CBC** shows exactly how cipher *modes of operation* make or break real applications.

![Suisei](/assets/images/picoctf/suisei-9.gif)

## Why Block Cipher Modes Matter

AES itself is a fixed-width pseudorandom permutation operating on **16-byte (128-bit) blocks**. Real payloads—session cookies, database rows, images, or API tokens—are rarely 16 bytes long. A mode of operation defines how to pad arbitrary-length plaintexts to multiples of 16 bytes (commonly via **PKCS#7**) and how consecutive blocks interact so that patterns inside the plaintext stay hidden.

## Stateless Determinism in AES-ECB

**Electronic Codebook (ECB)** is the simplest possible mode: it splits the padded plaintext into blocks $P_1, P_2, \dots, P_n$ and encrypts each block independently under the same key $K$:

$$C_i = E_K(P_i)$$

That independence causes two catastrophic failures:

1. **Pattern Leakage**: Whenever $P_i = P_j$, we immediately get $C_i = C_j$. In bitmap images this produces the infamous "ECB Penguin," where background and silhouette regions remain recognizable after encryption. In web tokens, repeated fields or zero-padded headers stand out immediately.
2. **Block Cut-and-Paste & Oracle Attacks**: Because blocks have no positional binding or integrity check, an attacker can reorder, duplicate, or drop 16-byte ciphertext blocks without triggering any error. Worse, if an application prepends or appends secret bytes inside an ECB oracle, an attacker can align one unknown byte at a time to a 16-byte boundary and brute-force the secret byte-by-byte.

## Block Chaining & Malleability in AES-CBC

**Cipher Block Chaining (CBC)** fixes cross-block determinism by XORing each plaintext block with the previous ciphertext block before applying AES, seeded with a fresh random 16-byte **Initialization Vector (IV)** ($C_0 = \text{IV}$):

$$C_i = E_K(P_i \oplus C_{i-1}), \qquad P_i = D_K(C_i) \oplus C_{i-1}$$

Even if $P_1 = P_2$, $C_1$ and $C_2$ look completely unrelated provided the IV is unpredictable (drawn from a CSPRNG per encryption, never reused or derived deterministically like a counter).

However, **CBC provides confidentiality only—not integrity**. Look at the decryption formula for block $P_2$: if an attacker flips bits in $C_1$ by XORing it with a mask $\Delta$, then $D_K(C_1 \oplus \Delta)$ scrambles $P_1$ into pseudorandom bytes, **but $P_2$ becomes $P_2 \oplus \Delta$ in a completely predictable way!** If a token places `role=guest` in block 2 and ignores scrambled bytes in block 1, an attacker can flip `guest` into `admin` without knowing the AES key.

## Lab Comparison Script & Output

Let us verify both behaviors in a local lab script using `pycryptodome`: first observing ECB block collisions, and then demonstrating a deterministic CBC bit-flip on a simulated structured session token.

```python
import os
from Crypto.Cipher import AES
from Crypto.Util.Padding import pad, unpad

key = os.urandom(16)
iv = os.urandom(16)

# 1. ECB determinism test on repeated 16-byte blocks
repeated = b"SUISEI_STELLAR!!" * 2
ct_ecb = AES.new(key, AES.MODE_ECB).encrypt(pad(repeated, 16))
print("ECB blocks equal?", ct_ecb[:16] == ct_ecb[16:32])

# 2. CBC bit-flipping demonstration (unauthenticated integrity failure)
# Block 0 (16 bytes): b"comment=padding;"
# Block 1 (16 bytes): b"role=user;ok=1  "
token = b"comment=padding;role=user;ok=1  "
ct_cbc = bytearray(AES.new(key, AES.MODE_CBC, iv).encrypt(pad(token, 16)))

# Flip 'user' -> 'root' in block 1 by patching bytes 5..9 of block 0
delta = bytes(a ^ b for a, b in zip(b"user", b"root"))
for offset, d in enumerate(delta):
    ct_cbc[5 + offset] ^= d

recovered = unpad(AES.new(key, AES.MODE_CBC, iv).decrypt(bytes(ct_cbc)), 16)
print("CBC block 0 corrupted?", recovered[:16] != token[:16])
print("CBC tampered block 1:", recovered[16:])
```

```text
ECB blocks equal? True
CBC block 0 corrupted? True
CBC tampered block 1: b'role=root;ok=1  '
```

On top of bit-flipping, exposing whether `unpad()` raised a `ValueError` creates a **CBC Padding Oracle**, letting an attacker recover the entire plaintext using roughly $128 \times \text{len}(C)$ oracle queries.

## Migrating to Authenticated Encryption (AEAD)

In modern software, do not choose between bare ECB and bare CBC—replace both with an **Authenticated Encryption with Associated Data (AEAD)** cipher such as **AES-GCM** or **ChaCha20-Poly1305**. AEAD computes an authentication tag over both the ciphertext and any unencrypted header (`AAD`), rejecting tampered bytes before decryption ever exposes plaintext or padding errors:

```python
nonce = os.urandom(12)  # 96-bit unique nonce per encryption
cipher = AES.new(key, AES.MODE_GCM, nonce=nonce)
cipher.update(b"v1:session-cookie")  # Authenticated Associated Data
ct, tag = cipher.encrypt_and_digest(b"role=user;ok=1")

# Verification fails with ValueError if ct, tag, nonce, or AAD is modified
verifier = AES.new(key, AES.MODE_GCM, nonce=nonce)
verifier.update(b"v1:session-cookie")
plaintext = verifier.decrypt_and_verify(ct, tag)
print("Verified AEAD plaintext:", plaintext.decode())
```

```text
Verified AEAD plaintext: role=user;ok=1
```

If you must interoperate with legacy AES-CBC systems, enforce **Encrypt-then-MAC** (HMAC-SHA256 computed over `IV || ciphertext`) and verify the MAC in constant time before calling `AES.decrypt` or `unpad`.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/automation/sui.gif)
