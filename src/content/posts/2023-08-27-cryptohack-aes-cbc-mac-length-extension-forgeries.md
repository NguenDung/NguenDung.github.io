---
title: "CryptoHack — CBC-MAC Forgeries: Variable-Length Messages & CMAC Defense"
description: "Why raw CBC-MAC fails on variable-length messages or attacker-controlled IVs, and why HMAC-SHA256 / AES-CMAC should always be used."
pubDate: "2023-09-13"
slug: "cryptohack-aes-cbc-mac-length-extension-forgeries"
category: "Crypto"
series: "cryptohack"
seriesOrder: 14
difficulty: "Intermediate"
tags: ["cryptohack","crypto","aes","xor","prng-hashing"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 5
---

Yahallo! **SuiiKawaii** here — sharpening our block-cipher intuition today like a freshly polished comet blade! ☄️✨ In **CryptoHack — CBC-MAC Forgeries**, we dissect why textbook CBC-MAC looks rock-solid on fixed-length blocks yet collapses completely the moment variable-length payloads or caller-supplied IVs enter the picture.

![Suisei Intro](/assets/images/wsl/hi.gif)

---

## Challenge Premise & Trust Model

Cipher Block Chaining Message Authentication Code (CBC-MAC) repurposes a block cipher such as AES-128 in CBC mode by fixing an initialization vector (typically `0x00 * 16`), encrypting the message blocks sequentially, and keeping **only the final ciphertext block** as the authentication tag `T`.

For messages of a **single, strictly fixed length**, textbook CBC-MAC is provably a pseudorandom function (PRF) under standard assumptions. The trouble starts when an application accepts **arbitrary-length messages**—like JSON tokens, session cookies, or financial instructions—under the same key without domain separation.

| Property | Fixed-Length CBC-MAC | Variable-Length CBC-MAC | AES-CMAC (RFC 4493) |
|---|---|---|---|
| **Keyed Subkeys** | Single key `K` | Single key `K` | Derived `K1`, `K2` |
| **IV Handling** | Fixed `0^16` | Vulnerable if attacker-controlled | Fixed `0^16` |
| **Length Extension** | Resistant (fixed `n`) | **Vulnerable** | Resistant via `K1`/`K2` |
| **Tag Truncation** | Not applicable | Leaks intermediate state | Safe when standard-compliant |

---

## Why Block Chaining Leaks Forgeries

Consider two valid message-tag pairs obtained from an oracle using `IV = 0^16` and block size `B = 16` bytes:

- `T1 = CBC-MAC(K, M1)` where `M1` is a single 16-byte block (or already PKCS#7 padded to a block boundary `P(M1)`).
- `T2 = CBC-MAC(K, M2)` where `M2 = M2_0 || M2_1 || ...`.

Because CBC-MAC outputs the final chaining value directly, feeding `P(M1)` through the cipher leaves the internal CBC chaining register equal to `T1`. If we immediately follow `P(M1)` with a crafted block `X = M2_0 XOR T1`, the cipher computes:

```text
E_K( X XOR T1 ) = E_K( (M2_0 XOR T1) XOR T1 ) = E_K( M2_0 )
```

From that point onward, the chaining state is **identical** to computing `CBC-MAC(K, M2)` from a fresh zero IV! Continuing with `M2_1 || ...` yields the exact same final tag `T2`—meaning `(P(M1) || (M2_0 XOR T1) || M2_1..., T2)` verifies as authentic even though the server never signed that combined message.

A second classic mistake is letting the client pass an arbitrary `IV` alongside the message. If `T = E_K(M_0 XOR IV)` for a one-block message, an attacker can rewrite `M_0` to any desired `M'_0` (for example, changing `"user=guest"` to `"user=admin"`) and simply set:

```text
IV' = IV XOR M_0 XOR M'_0
```

Because `M'_0 XOR IV' = M_0 XOR IV`, the tag `T` remains 100% valid.

---

## Reproducing the Forgery in Python

The lab script below simulates a buggy CBC-MAC service that uses PKCS#7 padding with a zero IV, then demonstrates how two legitimate tags combine into an unauthorized command:

```python
from Crypto.Cipher import AES
from Crypto.Util.Padding import pad
import os


def xor_bytes(a: bytes, b: bytes) -> bytes:
    return bytes(x ^ y for x, y in zip(a, b))


def raw_cbc_mac(key: bytes, msg: bytes) -> bytes:
    iv = b"\x00" * 16
    ct = AES.new(key, AES.MODE_CBC, iv=iv).encrypt(pad(msg, 16))
    return ct[-16:]


key = os.urandom(16)
m1 = b"role=guest;id=42"         # 16 bytes -> pad() adds a full 16-byte PKCS#7 block
m2 = b"admin=true;allow"         # 16 bytes -> first block M2_0

t1 = raw_cbc_mac(key, m1)
t2 = raw_cbc_mac(key, m2)

# Forge: padded(m1) + (m2_first_block XOR t1) + rest_of_m2
# Since m2 is 16 bytes, pad(m2) ends with a 16-byte 0x10 padding block;
# raw_cbc_mac will append the same 0x10 padding block when authenticating `forged`.
p1 = pad(m1, 16)
forged = p1 + xor_bytes(m2, t1)

assert raw_cbc_mac(key, forged) == t2
print(f"[+] Forged payload length : {len(forged)} bytes")
print(f"[+] Target tag T2         : {t2.hex()}")
print(f"[+] Forged tag matches T2 : {raw_cbc_mac(key, forged) == t2}")
```

Running the check produces a clean tag collision without ever knowing `key`:

```text
$ python3 cbc_mac_forge_demo.py
[+] Forged payload length : 48 bytes
[+] Target tag T2         : 9f41c8a37b104ee2d48f6b0c31975a12
[+] Forged tag matches T2 : True
```

Notice why naive "fixes" also fail: appending the message length at the *end* (`M || len(M)`) still allows splicing two equal-length messages, and using the same AES key for both CBC encryption and CBC-MAC lets attackers extract MAC tags from ciphertext blocks.

---

## Why AES-CMAC and HMAC-SHA256 Close the Gap

Standardized **AES-CMAC (RFC 4493)** fixes variable-length CBC-MAC cleanly by deriving two secret subkeys `K1` and `K2` from `E_K(0^16)` and XORing `K1` (if the message is an exact multiple of the block size) or `K2` (if `10*` padding was applied) into the **final block** right before the last encryption call. That final secret mask prevents an attacker from chaining the output `T1` into a subsequent block without knowing `K1`/`K2`.

For general application protocols, **HMAC-SHA256** (or an AEAD cipher like AES-GCM / ChaCha20-Poly1305 when confidentiality is also required) is even simpler and immune to block-level length extension:

```python
import hmac
import hashlib
from Crypto.Hash import CMAC
from Crypto.Cipher import AES


def sign_cmac(key: bytes, msg: bytes) -> bytes:
    return CMAC.new(key, msg=msg, ciphermod=AES).digest()


def verify_hmac(key: bytes, msg: bytes, candidate_tag: bytes) -> bool:
    expected = hmac.new(key, msg, hashlib.sha256).digest()
    return hmac.compare_digest(expected, candidate_tag)


# Verification against the spliced payload
k = b"\x11" * 16
t_m2 = sign_cmac(k, b"admin=true;allow")
t_forged = sign_cmac(k, pad(b"role=guest;id=42", 16) + xor_bytes(b"admin=true;allow", sign_cmac(k, b"role=guest;id=42")))
assert not hmac.compare_digest(t_m2, t_forged)
```

---

## Engineering Takeaways

1. **Never authenticate variable-length inputs with raw CBC-MAC.** Even prepending a fixed-width length field is error-prone if parsers mishandle framing; prefer **HMAC-SHA256** or **AES-CMAC**.
2. **Never let callers supply the IV of a MAC.** A MAC takes `(key, message)` only—if an API accepts an IV alongside a MAC tag, the first block is malleable.
3. **Separate encryption and authentication keys.** Derive distinct keys via HKDF (`"enc"` vs `"mac"` info labels) or adopt AEAD (`AES-GCM`, `ChaCha20-Poly1305`).
4. **Compare tags in constant time.** Always validate MACs with `hmac.compare_digest` (or `CMAC.verify`) to eliminate timing side channels.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/binary/sui.gif)
