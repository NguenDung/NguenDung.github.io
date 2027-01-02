---
title: "CryptoHack — Flipping Cookie: Why AES-CBC Needs Authentication (MAC/GCM)"
description: "Showing how CBC malleability alters plaintext blocks and why AEAD stops it — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-02-15"
slug: "cryptohack-flipping-cookie-cbc-bit-flipping-defense"
category: "Crypto"
series: "cryptohack"
seriesOrder: 17
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "aes", "cookies-sessions"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo! **SuiiKawaii** here — today we're looking at **CryptoHack — Flipping Cookie**, one of the cleanest demonstrations of why encryption without integrity checks breaks down on session tokens. Even when AES-CBC keeps every byte confidential from passive eavesdroppers, an attacker who controls the IV or a prior ciphertext block can deterministically rewrite decrypted plaintext.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

## The Illusion of Confidentiality Without Integrity

Developers often treat symmetric encryption as tamper-proofing: if the client cannot read the cookie, surely they cannot forge `admin=True`, right? In Cipher Block Chaining (CBC) mode, that assumption fails completely. AES-CBC provides **IND-CPA** confidentiality when paired with an unpredictable IV, meaning an observer learns nothing about the plaintext, yet it offers **zero ciphertext integrity**.

In the Flipping Cookie challenge pattern, a service mints an encrypted session cookie starting with `admin=False;expiry=<timestamp>`, prepends a 16-byte IV, and sends `iv || ciphertext` to the browser. Later, the verification endpoint accepts any `(iv, ciphertext)` pair, decrypts it with AES-CBC, unpads PKCS#7, and splits fields on `;` to check whether `admin=True` is present.

## Dissecting CBC Decryption & Block-0 Malleability

To see why this breaks, write out the decryption equation for the first 16-byte plaintext block $P_0$:

$$P_0 = D_K(C_0) \oplus \text{IV}$$

Because the server trusts the client-supplied $\text{IV}$, replacing $\text{IV}$ with a modified $\text{IV}' = \text{IV} \oplus \Delta$ leaves $D_K(C_0)$ untouched and shifts $P_0$ by that exact bitmask:

$$P_0' = D_K(C_0) \oplus (\text{IV} \oplus \Delta) = P_0 \oplus \Delta$$

Notice how surgical this is. You do not need the secret key $K$, and modifying $\text{IV}$ does not corrupt block $C_0$ into garbage—only flipping bits inside $C_{i-1}$ scrambles block $P_{i-1}$ while editing $P_i$. When the target field sits inside block $P_0$, mutating the IV cleanly edits $P_0$ without leaving any collateral decryption noise behind!

Aligning the 16-byte block makes the byte indices obvious:

- Indices `0..5`: `b"admin="`
- Indices `6..10`: `b"False"`
- Indices `11..15`: `b";expi"`

Since `b"False"` and `b"True;"` are both 5 bytes long, XORing $\text{IV}[6:11]$ with `b"False" ^ b"True;"` transforms `admin=False;expiry=...` into `admin=True;;expiry=...`. Most naive `;`-delimited parsers ignore the empty segment between `;;` and accept `admin=True`.

## Reproducing the Flipping Cookie Fault in a Local Lab

Let's simulate the vulnerable CBC cookie service locally and verify the exact byte-level XOR transform without touching any external host:

```python
import os
from Crypto.Cipher import AES
from Crypto.Util.Padding import pad, unpad

KEY = os.urandom(16)

def mint_cookie() -> tuple[bytes, bytes]:
    iv = os.urandom(16)
    payload = b"admin=False;expiry=1767225600"
    ct = AES.new(KEY, AES.MODE_CBC, iv).encrypt(pad(payload, 16))
    return iv, ct

def verify_cookie(iv: bytes, ct: bytes) -> dict[str, str]:
    pt = unpad(AES.new(KEY, AES.MODE_CBC, iv).decrypt(ct), 16)
    return dict(item.split("=", 1) for item in pt.decode().split(";") if item)

iv, ct = mint_cookie()
delta = bytes(a ^ b for a, b in zip(b"False", b"True;"))
forged_iv = iv[:6] + bytes(a ^ b for a, b in zip(iv[6:11], delta)) + iv[11:]

print("Original:", verify_cookie(iv, ct))
print("Forged  :", verify_cookie(forged_iv, ct))
```

Running this script produces deterministic verification output:

```text
$ python3 cbc_flip_lab.py
Original: {'admin': 'False', 'expiry': '1767225600'}
Forged  : {'admin': 'True', 'expiry': '1767225600'}
```

If the target string `admin=False` sat in block $P_1$ instead of $P_0$, you would flip bits in $C_0$ rather than the IV. In that case $P_0$ would turn into 16 bytes of pseudorandom garbage, so success would depend on the parser tolerating non-UTF-8 bytes before `;admin=True;`.

## Why Encrypt-then-MAC and AES-GCM Stop Bit-Flipping

The root defect is accepting unauthenticated ciphertext bytes across an untrusted client boundary. Adding an HMAC *before* encryption (MAC-then-Encrypt) helps only if implemented with extreme care against padding oracles; the industry-standard solution is **Authenticated Encryption with Associated Data (AEAD)** such as **AES-256-GCM** or **ChaCha20-Poly1305**, or strictly **Encrypt-then-MAC** where the tag covers `version || nonce || aad || ciphertext`.

With AES-GCM, the authentication tag (GMAC over GHASH) authenticates both the ciphertext and any Associated Authenticated Data (AAD) like key version or cookie schema name. Flipping a single bit in the ciphertext, AAD, or tag causes `decrypt()` to raise `InvalidTag` in constant time *before* any plaintext bytes are returned to the application parser.

```python
import os
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

KEY = AESGCM.generate_key(bit_length=256)
AAD = b"session-cookie:v2"

def seal_cookie(claims: bytes) -> bytes:
    nonce = os.urandom(12)  # 96-bit CSPRNG nonce; rotate key well before 2^32 seals
    ct = AESGCM(KEY).encrypt(nonce, claims, AAD)
    return nonce + ct

def open_cookie(token: bytes) -> bytes:
    nonce, ct = token[:12], token[12:]
    return AESGCM(KEY).decrypt(nonce, ct, AAD)

sealed = seal_cookie(b"admin=False;expiry=1767225600")
tampered = bytearray(sealed)
tampered[18] ^= 0x01  # Flip 1 bit in ciphertext

try:
    open_cookie(bytes(tampered))
except InvalidTag:
    print("Rejected tampered cookie before parsing.")
```

## Cookie Hardening Checklist

- **Enforce AEAD everywhere:** Replace raw `AES-CBC`, `AES-CTR`, or `AES-ECB` token formats with `AES-256-GCM` or `ChaCha20-Poly1305`, failing closed on `InvalidTag`.
- **Authenticate the nonce/IV:** Never allow a client to swap IVs independently; include the nonce in MAC inputs (or let GCM bind it automatically) and consider `XChaCha20-Poly1305` if high-volume random nonces risk 96-bit collisions.
- **Bind context via AAD:** Put schema version, tenant ID, and cookie purpose (`b"session-v2"`) in AAD to prevent cross-endpoint ciphertext substitution.
- **Use structured serialization:** Prefer JSON or protobuf inside the authenticated payload rather than fragile `;`-delimited strings.

Thanks for reading — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/re/sui.gif)
