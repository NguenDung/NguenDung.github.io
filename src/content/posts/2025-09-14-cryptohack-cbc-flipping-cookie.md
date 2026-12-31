---
title: "CryptoHack — CBC Bit-Flipping & Flipping Cookie"
description: "Why unauthenticated AES-CBC is malleable: how modifying bytes in the IV cleanly flips target bytes in the first decrypted plaintext block."
pubDate: "2025-10-13"
slug: "cryptohack-cbc-flipping-cookie"
category: "Crypto"
series: "cryptohack"
seriesOrder: 9
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "aes", "xor", "cookies-sessions"]
officialUrl: "https://cryptohack.org/challenges/aes/"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ One of the most common misconceptions in applied cryptography is assuming that encrypting a session cookie with AES automatically prevents tampering. **CryptoHack — Flipping Cookie** tears that assumption apart in sixteen bytes: **confidentiality without integrity leaves AES-CBC wide open to deterministic byte-level forgery**.

![Suisei Focus](/assets/images/picoctf/suisei-4.gif)

---

## Challenge Mechanics: Unauthenticated AES-CBC Cookies

In *Flipping Cookie*, the server issues an encrypted session token by building a structured string, generating a random 16-byte Initialization Vector (`IV`), and encrypting with AES-128-CBC + PKCS#7 padding:

```text
Plaintext P0 (bytes 0..15):  b"admin=False;expi"
Plaintext P1 (bytes 16..31): b"ry=1760350000\x03\x03\x03"
Returned token:              IV (16 bytes) || C0 (16 bytes) || C1 (16 bytes)
```

When a user submits `cookie` (`C0 || C1`) and `iv` back to the verification endpoint (`/check_admin/<cookie>/<iv>/`), the server decrypts with its secret key `K`, checks PKCS#7 padding, and tests whether `b"admin=True;"` appears in the recovered plaintext. Notice what is missing: **no HMAC, no signature, and no AEAD authentication tag**.

---

## Block-Level Algebra Behind the Bit-Flip

Why does modifying `IV` affect `P0` without touching `K`? Look at how AES-CBC chains decryption across 16-byte blocks:

$$P_0 = D_K(C_0) \oplus \text{IV}$$

$$P_i = D_K(C_i) \oplus C_{i-1} \quad (i \ge 1)$$

Because block decryption $D_K(C_0)$ outputs an opaque pseudorandom block that is simply XORed with `IV`, an attacker who controls `IV` can cancel out known plaintext bytes in $P_0$ and XOR in arbitrary replacement bytes:

$$\text{IV}' = \text{IV} \oplus P_0 \oplus P_{\text{target}}$$

When the server decrypts using $\text{IV}'$:

$$P_0' = D_K(C_0) \oplus \text{IV}' = D_K(C_0) \oplus \text{IV} \oplus P_0 \oplus P_{\text{target}} = P_0 \oplus P_0 \oplus P_{\text{target}} = P_{\text{target}}$$

Even better: unlike flipping a middle ciphertext block $C_{i-1}$—which scrambles $P_{i-1}$ into random garbage bytes—modifying `IV` alters **only** $P_0$. Blocks $P_1, P_2, \dots$ and their trailing PKCS#7 padding stay completely intact!

Let's map the exact offsets inside $P_0$:

```python
p0     = b"admin=False;expi"   # len = 16
target = b"admin=True;;expi"   # len = 16, or b"admin=True; expi"

for idx, (orig_b, new_b) in enumerate(zip(p0, target)):
    if orig_b != new_b:
        print(f"offset {idx:2d}: {chr(orig_b)!r} (0x{orig_b:02x}) -> {chr(new_b)!r} (0x{new_b:02x}), delta=0x{orig_b ^ new_b:02x}")
```

Because `False;` is 6 bytes (`[6:12]`) and `True;` is 5 bytes (`[6:11]`), we pad the extra byte at index 11 with `;` or a space (`b"admin=True; expi"`) so `"expiry=..."` remains parseable—or simply `b"admin=True;;expi"` since the checker searches for the substring `b"admin=True;"`.

---

## Reproducible Lab Verification (Offline CBC Oracle)

To verify the mechanics cleanly without touching remote hosts, we can model the exact AES-CBC cookie issuer and checker locally with `pycryptodome`:

```python
import os
from Crypto.Cipher import AES
from Crypto.Util.Padding import pad, unpad

SECRET_KEY = os.urandom(16)

def issue_cookie() -> tuple[bytes, bytes]:
    iv = os.urandom(16)
    plaintext = b"admin=False;expiry=1760350000"
    cipher = AES.new(SECRET_KEY, AES.MODE_CBC, iv)
    return iv, cipher.encrypt(pad(plaintext, 16))

def verify_cookie(iv: bytes, ciphertext: bytes) -> tuple[bool, bytes]:
    cipher = AES.new(SECRET_KEY, AES.MODE_CBC, iv)
    plaintext = unpad(cipher.decrypt(ciphertext), 16)
    return (b"admin=True;" in plaintext), plaintext

def flip_iv(iv: bytes, known_p0: bytes, target_p0: bytes) -> bytes:
    assert len(iv) == len(known_p0) == len(target_p0) == 16
    return bytes(a ^ b ^ c for a, b, c in zip(iv, known_p0, target_p0))

iv, ct = issue_cookie()
forged_iv = flip_iv(iv, b"admin=False;expi", b"admin=True;;expi")
is_admin, recovered = verify_cookie(forged_iv, ct)
print("Admin granted:", is_admin)
print("Recovered PT :", recovered)
```

Running this locally confirms how cleanly the prefix flips while the rest of the cookie survives intact:

```text
$ python3 cbc_flip_lab.py
Admin granted: True
Recovered PT : b'admin=True;;expiry=1760350000'
```

Notice that if `admin=False;` had lived in block $P_1$ instead of $P_0$, we would flip `C0` rather than `IV`; that would corrupt `P0` into 16 random bytes, which succeeds *only* if the parser tolerates binary garbage before `admin=True;` and never crashes on UTF-8 decoding.

---

## Migrating to Authenticated Encryption

Fixing CBC malleability requires cryptographic integrity verification *before* decryption or plaintext parsing:

1. **Use AEAD by default (`AES-GCM` or `ChaCha20-Poly1305`):** Authenticated Encryption with Associated Data binds the nonce/IV, ciphertext, and optional metadata (like key version or user ID) into a single authentication tag. Any 1-bit flip causes `decrypt_and_verify()` to raise `ValueError` immediately.
2. **If stuck on legacy CBC, use Encrypt-then-MAC:** Compute `HMAC-SHA256(mac_key, iv || ciphertext)` using a separate MAC key and verify in constant time (`hmac.compare_digest`) **before** calling `AES.decrypt` or `unpad` (preventing both bit-flipping and padding-oracle attacks).

```python
from Crypto.Cipher import AES
import os

def seal_cookie_gcm(key: bytes, payload: bytes, aad: bytes = b"session-v1") -> bytes:
    nonce = os.urandom(12)  # Never reuse (key, nonce) pairs in GCM!
    cipher = AES.new(key, AES.MODE_GCM, nonce=nonce)
    cipher.update(aad)
    ciphertext, tag = cipher.encrypt_and_digest(payload)
    return nonce + tag + ciphertext

def open_cookie_gcm(key: bytes, token: bytes, aad: bytes = b"session-v1") -> bytes:
    nonce, tag, ciphertext = token[:12], token[12:28], token[28:]
    cipher = AES.new(key, AES.MODE_GCM, nonce=nonce)
    cipher.update(aad)
    return cipher.decrypt_and_verify(ciphertext, tag)  # Raises ValueError on any tamper
```

Always treat unauthenticated ciphertexts—whether CBC, CTR, or OFB—as untrusted user input until verified with a MAC or AEAD tag.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
