---
title: "CryptoHack — ChaCha20-Poly1305: ARX Quarter-Rounds & Constant-Time Safety"
description: "Why ChaCha20-Poly1305 avoids AES cache-timing leaks on CPUs without AES-NI — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-03-04"
slug: "cryptohack-chacha20-poly1305-aead-internals"
category: "Crypto"
series: "cryptohack"
seriesOrder: 20
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "aes", "xor"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ In **CryptoHack — ChaCha20-Poly1305**, we move beyond classic block ciphers to Daniel J. Bernstein's **ARX** stream-plus-MAC AEAD specified in **RFC 8439**. Understanding how ChaCha20 mixes state without lookup tables explains why mobile devices, embedded ARM chips, and TLS 1.3 stacks lean on it for constant-time safety.

![Suisei Intro](/assets/images/advice/linux.gif)

## Why S-Boxes Leak Timing & How ARX Eliminates Lookups

Textbook software implementations of AES rely on precomputed lookup tables (`S-box` / `T-tables`) indexed by key-dependent bytes. On CPUs lacking hardware `AES-NI` or ARMv8 crypto extensions, secret-indexed memory reads hit different L1 cache lines—allowing co-located processes or precise remote timing probes (Bernstein, Flush+Reload, Prime+Probe) to infer key bits.

**ChaCha20** avoids lookup tables and secret-dependent branches completely. Every round uses only three **ARX** operations on 32-bit unsigned words:
- **A**ddition modulo $2^{32}$ (`(a + b) & 0xffffffff`)
- **R**otation left by fixed constants (`16, 12, 8, 7`)
- **X**OR (`a ^ b`)

Because every instruction executes in fixed cycles regardless of operand values, ChaCha20 is **naturally constant-time** in plain portable C, Rust, or Go.

## Inside the ChaCha20 4×4 Matrix & Quarter-Round

ChaCha20 organizes its 512-bit internal state as a $4 \times 4$ matrix of 32-bit little-endian words:
- Row 0: 128-bit ASCII constant `"expand 32-byte k"` (`0x61707865`, `0x3320646e`, `0x79622d32`, `0x6b206574`)
- Rows 1–2: 256-bit secret key (8 words)
- Row 3: 32-bit block counter + 96-bit nonce (3 words)

Twenty rounds run as 10 alternating **column rounds** and **diagonal rounds**, each applying four `quarter_round` transformations:

```python
def rotl32(v: int, n: int) -> int:
    return ((v << n) & 0xFFFFFFFF) | (v >> (32 - n))

def quarter_round(state: list[int], a: int, b: int, c: int, d: int) -> None:
    state[a] = (state[a] + state[b]) & 0xFFFFFFFF; state[d] = rotl32(state[d] ^ state[a], 16)
    state[c] = (state[c] + state[d]) & 0xFFFFFFFF; state[b] = rotl32(state[b] ^ state[c], 12)
    state[a] = (state[a] + state[b]) & 0xFFFFFFFF; state[d] = rotl32(state[d] ^ state[a], 8)
    state[c] = (state[c] + state[d]) & 0xFFFFFFFF; state[b] = rotl32(state[b] ^ state[c], 7)
```

Notice the RFC 8439 **feed-forward addition** at the end of 20 rounds: adding the original 16-word input state back into the permuted state (`(working[i] + initial[i]) & 0xffffffff`) prevents an attacker who observes a keystream block from inverting the 20 rounds back to the key.

```text
RFC 8439 Test Vector (Section 2.1.1 Quarter Round):
Input : a=0x11111111, b=0x01020304, c=0x9b8d6f43, d=0x01234567
Output: a=0xea2a92f4, b=0xcb1cf8ce, c=0x4581472e, d=0x5881c4bb
```

## RFC 8439 Construction: One-Time Poly1305 Keys & Padding

In `ChaCha20-Poly1305` (RFC 8439 Section 2.8), block counter `0` is reserved strictly to derive a **one-time 256-bit Poly1305 MAC key**: the first 32 bytes of `ChaCha20(key, counter=0, nonce)` split into `r` (clamped to clear specific top/nibble bits for fast 130-bit arithmetic) and `s` (added mod $2^{128}$). Payload encryption then starts at `counter=1`.

The Poly1305 tag authenticates a padded transcript over $\mathbb{F}_{2^{130}-5}$:

```python
def poly1305_mac_input(aad: bytes, ciphertext: bytes) -> bytes:
    pad16 = lambda b: b"\x00" * ((16 - len(b) % 16) % 16)
    return (
        aad + pad16(aad)
        + ciphertext + pad16(ciphertext)
        + len(aad).to_bytes(8, "little")
        + len(ciphertext).to_bytes(8, "little")
    )
```

Including explicit little-endian 64-bit lengths at the tail prevents boundary ambiguity between `aad` and `ciphertext`.

## Inspecting Constant-Time Properties & Nonce Misuse Risks

While ChaCha20 avoids cache-timing leaks, **nonce reuse remains catastrophic**. Encrypting two messages with the same `(key, nonce)` exposes `P1 ^ P2`—and worse, reusing the same Poly1305 one-time key `(r, s)` allows an attacker to subtract two MAC polynomials mod $2^{130}-5$, solve a low-degree polynomial for `r`, and forge arbitrary tags on future messages encrypted with that nonce.

When random nonces are required across stateless microservices without a monotonic counter, prefer **XChaCha20-Poly1305**, which hashes a 192-bit (24-byte) nonce through `HChaCha20` into a fresh subkey before running standard ChaCha20-Poly1305:

```rust
use chacha20poly1305::{
    aead::{Aead, KeyInit, Payload},
    XChaCha20Poly1305, XNonce,
};
use rand_core::{OsRng, RngCore};

pub fn seal_message(key_bytes: &[u8; 32], aad: &[u8], plaintext: &[u8]) -> Vec<u8> {
    let cipher = XChaCha20Poly1305::new(key_bytes.into());
    let mut nonce_bytes = [0u8; 24];
    OsRng.fill_bytes(&mut nonce_bytes);

    let ct = cipher
        .encrypt(XNonce::from_slice(&nonce_bytes), Payload { msg: plaintext, aad })
        .expect("AEAD encryption failure");

    [nonce_bytes.as_slice(), ct.as_slice()].concat()
}
```

## Production Deployment Guidance

- **Pick ChaCha20-Poly1305 on non-AES-NI hardware:** Mobile apps, IoT gateways, and ARMv7/RISC-V nodes gain both constant-time side-channel immunity and 3–4× throughput over software AES-GCM.
- **Guard 96-bit nonces:** Under RFC 8439, enforce unique `(key, nonce)` pairs via atomic counters or key rotation well before $2^{32}$ random seals; switch to 192-bit `XChaCha20-Poly1305` for distributed stateless writers.
- **Verify constant-time tag checks:** Ensure custom wrappers compare the 16-byte Poly1305 tag using `hmac.compare_digest` / `subtle::ConstantTimeEq` rather than short-circuit `==`.

Thanks for reading — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
