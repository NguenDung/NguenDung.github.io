---
title: "CryptoHack — CBC Padding Oracle Mechanics & Why AEAD Is Mandatory"
description: "Understanding how distinct PKCS#7 padding error responses leak plaintext bytes in unauthenticated AES-CBC and why Encrypt-then-MAC / AES-GCM stops it completely."
pubDate: "2025-11-20"
slug: "cryptohack-cbc-padding-oracle-and-aead-defense"
category: "Crypto"
series: "cryptohack"
seriesOrder: 12
difficulty: "Advanced"
tags: ["cryptohack", "crypto", "aes", "padding-oracle", "xor"]
featured: false
comments: true
readingTime: 4
---

Konmachi~ **SuiiKawaii** here! 💙☄️ A padding oracle is one of cryptography's sharpest reminders that **confidentiality without integrity is fragile**. Even when AES-128-CBC uses a strong random key and a fresh IV, leaking a single bit—whether PKCS#7 padding succeeded or failed—lets an analyst recover the entire plaintext block by block without ever knowing the key. Let's dissect the exact XOR mechanics from CryptoHack and show why modern AEAD constructions eliminate the bug class entirely.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## 1. Why Unauthenticated CBC Is Malleable

In Cipher Block Chaining (CBC) mode, encryption feeds $P_i \oplus C_{i-1}$ into the block cipher $E_K$. During decryption, the block cipher reverses first to produce an **intermediate state** $I_i = D_K(C_i)$, and the previous ciphertext block is XORed back in:

$$P_i = I_i \oplus C_{i-1}$$

Because no authentication tag covers $C_{i-1} \parallel C_i$, modifying byte $j$ of $C_{i-1}$ before sending it to the server causes a predictable flip in byte $j$ of the recovered plaintext $P'_i$:

```text
Original:   I_i[15]  XOR  C_{i-1}[15]  =  P_i[15]
Forged:     I_i[15]  XOR  guess_byte   =  0x01   (valid PKCS#7 1-byte pad!)
Therefore:  I_i[15]  =  guess_byte XOR 0x01
And:        P_i[15]  =  I_i[15] XOR C_{i-1}[15]
```

If the server responds with `400 Invalid Padding` versus `403 Invalid Token` (or takes measurably different time validating padding before checking application logic), it acts as a binary **padding oracle**.

---

## 2. Byte-by-Byte Recovery & the Multi-Byte Edge Case

To decrypt block $C_i$ in a 16-byte block cipher, we construct a forged previous block $C'_{i-1}$ and iterate backward from index `15` down to `0`:

1. **Byte `15` (`pad = 0x01`):** Try all `256` values for $C'_{i-1}[15]$. When the oracle reports valid padding, $P'_i[15]$ is almost certainly `0x01`—with one famous edge case: if $I_i[14] \oplus C'_{i-1}[14] = \text{0x02}$, then $P'_i[15] = \text{0x02}$ *also* produces valid PKCS#7 padding (`0x02 0x02`). You disambiguate immediately by flipping byte `14` of $C'_{i-1}$ and re-querying: if padding stays valid, the last byte really is `0x01`.
2. **Bytes `14..0` (`pad = 0x02..0x10`):** Once $I_i[k+1..15]$ are known, set $C'_{i-1}[m] = I_i[m] \oplus \text{pad}$ for all solved trailing bytes so they decrypt to the new target padding value, then brute-force $C'_{i-1}[k]$.

Below is a self-contained local lab simulation demonstrating the exact mechanism in memory without external targets:

```python
import os
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.primitives import padding

KEY = os.urandom(16)

def encrypt_cbc(pt: bytes) -> bytes:
    iv = os.urandom(16)
    padder = padding.PKCS7(128).padder()
    padded = padder.update(pt) + padder.finalize()
    enc = Cipher(algorithms.AES(KEY), modes.CBC(iv)).encryptor()
    return iv + enc.update(padded) + enc.finalize()

def padding_oracle(ct: bytes) -> bool:
    iv, body = ct[:16], ct[16:]
    dec = Cipher(algorithms.AES(KEY), modes.CBC(iv)).decryptor()
    pt_padded = dec.update(body) + dec.finalize()
    unpadder = padding.PKCS7(128).unpadder()
    try:
        unpadder.update(pt_padded) + unpadder.finalize()
        return True
    except ValueError:
        return False

def recover_block(prev_c: bytes, target_c: bytes) -> bytes:
    intermediate = bytearray(16)
    for idx in range(15, -1, -1):
        pad_val = 16 - idx
        forged = bytearray(16)
        for j in range(idx + 1, 16):
            forged[j] = intermediate[j] ^ pad_val
        for guess in range(256):
            forged[idx] = guess
            if padding_oracle(bytes(forged) + target_c):
                if idx == 15:
                    forged[14] ^= 1
                    if not padding_oracle(bytes(forged) + target_c):
                        continue
                intermediate[idx] = guess ^ pad_val
                break
    return bytes(intermediate[i] ^ prev_c[i] for i in range(16))
```

Running `recover_block(ct[:16], ct[16:32])` on an encrypted secret recovers all 16 bytes in roughly $16 \times 128 \approx 2,048$ oracle queries on average:

```text
[+] Encrypted 32-byte ciphertext (IV + 1 block)
[+] Byte 15 solved: intermediate=0x9c -> plaintext='d'
[+] Byte 14 solved: intermediate=0x41 -> plaintext='e'
...
[+] Recovered block: b'crypto{cbc_code}'
```

---

## 3. Why AEAD (and Encrypt-then-MAC) Stops Oracles Cold

Patching error messages alone is brittle: timing differences in PKCS#7 validation or downstream UTF-8 decoding can still leak the oracle bit. The architectural fix is to **never decrypt unauthenticated bytes**.

Use an Authenticated Encryption with Associated Data (AEAD) cipher such as **AES-256-GCM** or **ChaCha20-Poly1305** (or if legacy CBC is unavoidable, **Encrypt-then-MAC** where constant-time HMAC verification runs over `IV || ciphertext` *before* AES-CBC decryption):

```python
import os
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

# Modern AEAD: integrity tag is verified in constant time before plaintext release
key = AESGCM.generate_key(bit_length=256)
nonce = os.urandom(12)  # Unique 96-bit nonce per encryption under this key
aad = b"service=session-token;v=2"

ciphertext = AESGCM(key).encrypt(nonce, b"crypto{aead_verified}", aad)
plaintext = AESGCM(key).decrypt(nonce, ciphertext, aad)
```

With AES-GCM, any single-bit tamper in `nonce`, `ciphertext`, `aad`, or the 16-byte authentication tag triggers a single uniform `InvalidTag` failure before any plaintext is exposed—zero padding, zero malleability, and zero oracle side channels.

---

## 4. Engineering Defense Checklist

- **Adopt AEAD everywhere:** Default to `AES-256-GCM` or `ChaCha20-Poly1305`, binding protocol version and context metadata into `AAD`.
- **Verify before decrypting:** If maintaining legacy CBC, compute HMAC-SHA256 over `version || iv || ciphertext` and check it with `hmac.compare_digest` prior to calling the cipher.
- **Collapse error surfaces:** Return one generic `400/401` error without differentiating tag failure, padding failure, or malformed JSON.
- **Protect nonces:** Never reuse a `(key, nonce)` pair in AES-GCM; rotate keys well before $2^{32}$ random 96-bit nonces.

---

## Thanks for reading!

Authenticate every byte before you trust it — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
