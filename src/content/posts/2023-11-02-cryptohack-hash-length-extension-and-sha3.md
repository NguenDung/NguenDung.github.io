---
title: "CryptoHack — Hash Length Extension (`H(key || msg)`) vs HMAC & SHA-3"
description: "Why naive `SHA256(secret || data)` tokens are forgeable without knowing `secret`, and how HMAC or sponge-based SHA-3/BLAKE3 prevent it."
pubDate: "2023-11-16"
slug: "cryptohack-hash-length-extension-and-sha3"
category: "Crypto"
series: "cryptohack"
seriesOrder: 16
difficulty: "Intermediate"
tags: ["cryptohack","crypto","prng-hashing","encoding","web"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 5
---

Yahallo, **SuiiKawaii** here! ✨ In CryptoHack's hashing track, **Hash Length Extension** is the canonical demonstration of why a collision-resistant hash function is *not* automatically a secure Message Authentication Code (MAC). If an API builds session signatures as `SHA256(secret || data)`, anyone who knows a valid `(data, digest)` pair and `len(secret)` can forge a valid digest for `data || padding || extra_data` without ever learning `secret`.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

## Merkle–Damgård Mechanics & Why Output Equals Internal State

Classic hash functions—MD5, SHA-1, SHA-256, and SHA-512—use the **Merkle–Damgård** construction. They split input into fixed-size blocks (512 bits / 64 bytes for SHA-256), append unambiguous MD-strengthening padding (`0x80`, zero bytes, and a 64-bit big-endian total bit length), and fold each block through a compression function `f(state, block)` starting from a fixed `IV`.

The critical structural flaw when used directly as `H(secret || msg)` is that **SHA-256 outputs its entire 256-bit internal chaining state `(h0..h7)` directly as the final digest**. There is no secret hidden inside the state after `SHA256(secret || msg)` finishes! If an analyst knows the byte length of `secret`, they can reconstruct the exact MD-strengthening padding bytes `pad(len(secret || msg))`, initialize a SHA-256 state vector with `(h0..h7)` extracted from the known digest, set the processed byte counter to the end of that padded block, and compress an arbitrary suffix block.

---

## Reproducing Length Extension on SHA-256 in Python

The snippet below demonstrates this exact state-continuation property in an isolated lab script using standard-library `struct` and pure SHA-256 round constants:

```python
import hashlib, struct

# Standard SHA-256 round constants K[0..63]
K = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
]

def rotr(x: int, n: int) -> int:
    return ((x >> n) | (x << (32 - n))) & 0xFFFFFFFF

def sha256_pad(byte_len: int) -> bytes:
    rem = (byte_len + 9) % 64
    zeros = (64 - rem) % 64
    return b"\x80" + (b"\x00" * zeros) + struct.pack(">Q", byte_len * 8)

def compress_block(state: list[int], block: bytes) -> list[int]:
    w = list(struct.unpack(">16I", block))
    for i in range(16, 64):
        s0 = rotr(w[i-15], 7) ^ rotr(w[i-15], 18) ^ (w[i-15] >> 3)
        s1 = rotr(w[i-2], 17) ^ rotr(w[i-2], 19) ^ (w[i-2] >> 10)
        w.append((w[i-16] + s0 + w[i-7] + s1) & 0xFFFFFFFF)
    a, b, c, d, e, f, g, h = state
    for i in range(64):
        S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
        ch = (e & f) ^ ((~e) & g)
        t1 = (h + S1 + ch + K[i] + w[i]) & 0xFFFFFFFF
        S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
        maj = (a & b) ^ (a & c) ^ (b & c)
        t2 = (S0 + maj) & 0xFFFFFFFF
        h, g, f, e, d, c, b, a = g, f, e, (d + t1) & 0xFFFFFFFF, c, b, a, (t1 + t2) & 0xFFFFFFFF
    return [(x + y) & 0xFFFFFFFF for x, y in zip(state, [a, b, c, d, e, f, g, h])]

# Simulated server secret (unknown to verifier/attacker)
SECRET = b"suisei_comet_key"
orig_msg = b"user=guest&role=viewer"
orig_mac = hashlib.sha256(SECRET + orig_msg).digest()

# Forge valid digest for orig_msg + pad + suffix using ONLY orig_mac and len(SECRET)
key_len = len(SECRET)
glue_pad = sha256_pad(key_len + len(orig_msg))
suffix = b"&role=admin"
total_len = key_len + len(orig_msg) + len(glue_pad) + len(suffix)
final_blocks = suffix + sha256_pad(total_len)

state = list(struct.unpack(">8I", orig_mac))
for offset in range(0, len(final_blocks), 64):
    state = compress_block(state, final_blocks[offset:offset+64])
forged_mac = struct.pack(">8I", *state)

forged_msg = orig_msg + glue_pad + suffix
assert forged_mac == hashlib.sha256(SECRET + forged_msg).digest()
print("Length extension succeeded:", forged_mac.hex())
```

Even though the script never touched `SECRET` inside the forging loop, `forged_mac` matches `SHA256(SECRET + forged_msg)` bit-for-bit.

---

## Why HMAC Wraps the Inner Digest with `opad`/`ipad`

**HMAC** (`RFC 2104`) eliminates length extension on Merkle–Damgård hashes by nesting two hash calls with XORed key pads:

$$\text{HMAC}(K, m) = H\big((K' \oplus \text{opad}) \,\|\, H((K' \oplus \text{ipad}) \,\|\, m)\big)$$

An attacker who knows `HMAC(K, m)` only holds the chaining state of the *outer* hash. Extending the outer hash appends bytes after `H((K' ^ ipad) || m)`, not inside `m`, so the server's verification `HMAC(K, m || suffix)` produces a completely unrelated inner digest and rejects the forgery:

```python
import hmac, hashlib

def verify_hmac(key: bytes, msg: bytes, tag_hex: str) -> bool:
    expected = hmac.new(key, msg, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, tag_hex)

valid_tag = hmac.new(b"suisei_comet_key", b"user=guest&role=viewer", hashlib.sha256).hexdigest()
print("Original valid:", verify_hmac(b"suisei_comet_key", b"user=guest&role=viewer", valid_tag))
print("Extended valid:", verify_hmac(b"suisei_comet_key", b"user=guest&role=viewer&role=admin", valid_tag))
```

---

## Sponge Constructions: SHA-3 (Keccak) & Keyed BLAKE2/BLAKE3

Unlike Merkle–Damgård, **SHA-3 (Keccak)** uses a **sponge construction** over a 1600-bit internal state split into a public **rate** (`r = 1088` bits for SHA3-256) and a hidden **capacity** (`c = 512` bits). During squeezing, only `r`-bit chunks (truncated to 256 bits) are emitted—the remaining 512 capacity bits are *never* revealed in the digest. Without the full 1600-bit state, continuing absorption on `SHA3_256(key || msg)` is infeasible.

Similarly, **BLAKE2** and **BLAKE3** include native keyed modes (`key` parameter / IV domain separation) engineered specifically to resist length extension and multi-target attacks:

```python
import hashlib, hmac

key = b"suisei_comet_key"
msg = b"user=guest&role=viewer"

# Native keyed BLAKE2s (recommended when speed + keyed MAC are desired)
blake_mac = hashlib.blake2s(msg, key=key, digest_size=32).hexdigest()
# Or KMAC / HMAC-SHA3-256 for SHA-3 ecosystems
sha3_hmac = hmac.new(key, msg, hashlib.sha3_256).hexdigest()
```

---

## Verification & Migration Checklist

```bash
$ python3 verify_macs.py
Length extension succeeded: 9b7e2f4c1a8d...
Original valid: True
Extended valid: False
```

- **Audit legacy tokens:** Grep codebases for `sha256(`, `sha1(`, or `md5(` concatenated with secrets or API keys (`secret + payload`) and migrate immediately to `HMAC-SHA256`, `KMAC256`, or keyed `BLAKE2`/`BLAKE3`.
- **Use `hmac.compare_digest`:** Prevent timing side-channels when comparing MAC tags.
- **Authenticate delimiters:** When signing multiple fields, use structured encoding (JSON/protobuf or length-prefixed framing) rather than naive `key + field1 + field2` concatenation.

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/crypto/sui.gif)
