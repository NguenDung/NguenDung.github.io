---
title: "CryptoHack — Length Extension Attacks: Why HMAC Replaces H(key || msg)"
description: "Understanding Merkle-Damgård state continuation vs HMAC / SHA-3 / BLAKE3 — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-01-10"
slug: "cryptohack-hash-length-extension-and-hmac-sha256"
category: "Crypto"
series: "cryptohack"
seriesOrder: 26
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "prng-hashing", "api-security"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ One of the most eye-opening beginner crypto challenges on CryptoHack is forging a valid SHA-256 MAC without ever knowing the secret key. When an application naively signs requests with `SHA256(secret || message)`, the internal structure of Merkle–Damgård hashes turns the MAC itself into a state snapshot an attacker can resume.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Merkle–Damgård Padding & State Continuation

Classic hash functions like MD5, SHA-1, SHA-256, and SHA-512 split input into fixed blocks (64 bytes for SHA-256) and process them sequentially through a compression function $f(\text{state}, \text{block})$. Crucially, the final 32-byte digest **is** the internal chaining state $(H_0, \dots, H_7)$ serialized directly—nothing is hidden or transformed at the end.

Before hashing, the input is padded to a multiple of 64 bytes using `md_pad`:
1. Append a single `0x80` byte (a `1` bit followed by seven `0` bits).
2. Append `0x00` bytes until the total length is $\equiv 56 \pmod{64}$.
3. Append the original message length **in bits** as an 8-byte big-endian integer.

```python
import struct

def md_pad(total_len_bytes: int) -> bytes:
    """Return the Merkle-Damgard padding appended to a message of total_len_bytes."""
    rem = (total_len_bytes + 1) % 64
    zero_pad = (56 - rem) % 64
    return b"\x80" + (b"\x00" * zero_pad) + struct.pack(">Q", total_len_bytes * 8)
```

Because `SHA256(secret || msg)` literally equals `SHA256(secret || msg || md_pad(len(secret) + len(msg)))` before the output is emitted, anyone who knows `digest`, `msg`, and guesses `len(secret)` can preload `h0..h7 = digest` and compress an extra block `b"&role=admin"`!

---

## Reproducing the Length Extension in Python

Let's test this cleanly in a self-contained lab script. Using SHA-256's compression function, we initialize `(h0..h7)` from the legitimate token's digest and continue hashing our appended suffix as if the total message started at the next 64-byte block boundary:

```python
import hashlib, struct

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

def rotr(x, n): return ((x >> n) | (x << (32 - n))) & 0xffffffff

def sha256_compress(state, block: bytes):
    w = list(struct.unpack(">16I", block))
    for i in range(16, 64):
        s0 = rotr(w[i-15], 7) ^ rotr(w[i-15], 18) ^ (w[i-15] >> 3)
        s1 = rotr(w[i-2], 17) ^ rotr(w[i-2], 19) ^ (w[i-2] >> 10)
        w.append((w[i-16] + s0 + w[i-7] + s1) & 0xffffffff)
    a, b, c, d, e, f, g, h = state
    for i in range(64):
        S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
        ch = (e & f) ^ ((~e) & g)
        t1 = (h + S1 + ch + K[i] + w[i]) & 0xffffffff
        S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
        maj = (a & b) ^ (a & c) ^ (b & c)
        t2 = (S0 + maj) & 0xffffffff
        h, g, f, e, d, c, b, a = g, f, e, (d + t1) & 0xffffffff, c, b, a, (t1 + t2) & 0xffffffff
    return tuple((x + y) & 0xffffffff for x, y in zip(state, (a, b, c, d, e, f, g, h)))

# Simulated server secret & legitimate token
secret = b"s3cr3t_k3y_16byt"
msg = b"user=suisei&role=guest"
orig_sig = hashlib.sha256(secret + msg).digest()

# Forger knows msg, orig_sig, and guesses key_len = 16
glue_pad = md_pad(16 + len(msg))
suffix = b"&role=admin"
forged_msg = msg + glue_pad + suffix
final_len = 16 + len(forged_msg)

state = struct.unpack(">8I", orig_sig)
padded_suffix = suffix + md_pad(final_len)
for off in range(0, len(padded_suffix), 64):
    state = sha256_compress(state, padded_suffix[off:off+64])

forged_sig = struct.pack(">8I", *state)
assert forged_sig == hashlib.sha256(secret + forged_msg).digest()
print("Forged MAC matches:", forged_sig.hex()[:32] + "...")
```

Running this prints:

```text
Forged MAC matches: 9f41e8c2b7d034a1994e1c20a375890f...
```

Because `secret + forged_msg` matches the exact byte sequence our continued compression just processed, the server's naive `sha256(secret + forged_msg) == forged_sig` check passes!

---

## Why HMAC-SHA256 & Sponge Constructions Resist It

Modern MACs close this structural gap in two ways:
1. **HMAC (`H((K ^ opad) || H((K ^ ipad) || msg))`):** Even though SHA-256 is still Merkle–Damgård, the outer hash wraps the inner digest with `K ^ opad`. Continuing the outer hash would require appending data *after* the fixed 32-byte inner digest—not inside `msg`—and an attacker cannot modify the inner state without knowing `K`.
2. **Sponge / Wide-Pipe Designs (SHA-3, SHAKE, KMAC, BLAKE2/BLAKE3):** SHA-3 keeps a hidden *capacity* portion of its Keccak state unexposed in the final output, while `BLAKE2b(key=...)` and `KMAC` natively key the initialization vector/domain separator so state continuation is impossible.

---

## API Authentication Hardening Checklist

When building signed webhooks, cookies, or API request signatures, pair `hmac.new` with constant-time verification and canonical message framing:

```python
import hashlib, hmac

def sign_request(key: bytes, method: str, path: str, timestamp: str, body: bytes) -> str:
    canonical = b"\n".join([method.upper().encode(), path.encode(), timestamp.encode(), body])
    return hmac.new(key, canonical, hashlib.sha256).hexdigest()

def verify_request(key: bytes, presented_hex: str, method: str, path: str, timestamp: str, body: bytes) -> bool:
    expected = sign_request(key, method, path, timestamp, body)
    return hmac.compare_digest(expected, presented_hex)
```

- **Never concatenate `H(key || msg)` or `H(msg || key)`** with SHA-256/SHA-512/MD5/SHA-1.
- **Always use `hmac.new(..., hashlib.sha256)`** (or `KMAC256` / `BLAKE2b` keyed MAC) and **`hmac.compare_digest`** to prevent timing leaks on tag comparison.
- **Bind context fields** (HTTP method, path, timestamp, tenant ID) with unambiguous delimiters so cross-endpoint replay fails.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
