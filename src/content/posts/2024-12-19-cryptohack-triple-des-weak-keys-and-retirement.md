---
title: "CryptoHack — Triple DES: Sweet32 64-Bit Blocks & Migrating to AES-256"
description: "Why 64-bit block ciphers and DES weak keys are deprecated by NIST — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-02-27"
slug: "cryptohack-triple-des-weak-keys-and-retirement"
category: "Crypto"
series: "cryptohack"
seriesOrder: 19
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "aes", "xor"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **CryptoHack — Triple DES (3DES)** to unpack why NIST formally disallowed 3DES after 2023. Even with three 56-bit keys stitched together, 3DES remains chained to DES's tiny 64-bit block size and legacy Feistel weak-key quirks—making it vulnerable to **Sweet32** birthday collisions and key-schedule edge cases.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

## The 64-Bit Block Bottleneck and Sweet32 Collisions

Triple DES applies DES three times in Encrypt-Decrypt-Encrypt order:

$$C = E_{K_3}(D_{K_2}(E_{K_1}(P)))$$

While 3-key 3DES provides roughly 112 bits of effective security against meet-in-the-middle attacks (and 2-key 3DES where $K_1 = K_3$ drops to ~80 bits), **increasing key length does not expand the 64-bit (8-byte) block size**.

In CBC mode, whenever two 64-bit ciphertext blocks collide ($C_i = C_j$), the underlying bijective permutation forces their inputs to match:

$$P_i \oplus C_{i-1} = P_j \oplus C_{j-1} \implies P_i \oplus P_j = C_{i-1} \oplus C_{j-1}$$

Because $C_{i-1}$ and $C_{j-1}$ are visible on the wire, a single block collision immediately leaks the XOR difference between two plaintext blocks. By the birthday paradox, a collision becomes likely around $2^{64/2} = 2^{32}$ blocks—roughly **32 GiB** of traffic under one key. In 2016, the **Sweet32** attack proved an attacker forcing repeated HTTPS requests inside a long-lived TLS session could capture 785 GB in a few hours and extract HTTP session cookies.

## DES Weak Keys, Keying Options & Complementation Flaws

Beyond small blocks, DES itself has **four weak keys** and **twelve semi-weak keys** caused by its Feistel round subkey schedule (which splits the 56 effective bits into two 28-bit halves and shifts them). For a DES weak key—such as all-zeros `0x0101010101010101` (with odd parity bits) or alternating halves `0x01FE01FE01FE01FE`—all 16 round subkeys are identical or palindromic.

As a result, encryption becomes its own inverse:

$$E_K(E_K(P)) = P$$

In 3DES, if an API allows weak keys or sets $K_1 = K_2$ (or $K_2 = K_3$), the first two stages cancel out ($D_K(E_K(P)) = P$), collapsing 3DES down to single 56-bit DES. If someone sets $K_1 = K_2 = K_3 = K_{\text{weak}}$, encrypting twice recovers the original plaintext directly!

## Verifying Block Collision Math & Weak-Key Self-Inversion

Let's verify both the DES weak-key involution property and the 64-bit Sweet32 birthday threshold in Python:

```python
from Crypto.Cipher import DES, DES3
import math

# Classic DES weak key (parity bits set to odd): all subkeys are equal
WEAK_KEY = bytes.fromhex("0101010101010101")
pt = b"STARLIGH"  # 8-byte (64-bit) DES block

# Double-encrypting under a DES weak key acts as an involution
once = DES.new(WEAK_KEY, DES.MODE_ECB).encrypt(pt)
twice = DES.new(WEAK_KEY, DES.MODE_ECB).encrypt(once)
assert twice == pt
print("DES weak-key involution verified:", twice)

# Sweet32 birthday calculation for 64-bit blocks (8 bytes per block)
blocks = 2**32
gib = (blocks * 8) / (1024**3)
p_collision_at_2_32 = 1 - math.exp(-(blocks * (blocks - 1)) / (2 * (2**64)))
print(f"2^32 blocks = {gib:.1f} GiB -> collision probability ~ {p_collision_at_2_32:.3f}")
```

Even `DES3.adjust_key_parity()` only fixes parity bits—it will raise `ValueError: Triple DES key degenerates to single DES` in modern PyCryptodome if $K_1 = K_2$, yet legacy C/Java implementations still silently accept weak or degenerate keys if unchecked.

## Auditing Legacy TLS/SSH Configurations for 3DES

When auditing production TLS endpoints or reverse proxies, verify that `3DES` and `DES-CBC3` cipher suites are completely absent from TLS 1.2 negotiations (TLS 1.3 removed 3DES entirely):

```bash
# Probe an internal staging endpoint for deprecated 3DES suites
openssl s_client -connect staging.internal:443 -tls1_2 -cipher '3DES' </dev/null 2>&1 | grep -E "Cipher is|handshake failure"
```

In `nginx`, enforce AEAD-only cipher suites so 64-bit block ciphers cannot be negotiated during downgrade probes:

```nginx
ssl_protocols TLSv1.2 TLSv1.3;
ssl_ciphers ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305;
ssl_prefer_server_ciphers on;
```

## Migration Blueprint to AES-256-GCM

For persisted database columns or legacy token formats still encrypted with 3DES, perform a zero-downtime **read-old / write-new** envelope migration:

```python
import os
from Crypto.Cipher import DES3
from Crypto.Util.Padding import unpad
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

def migrate_3des_record(legacy_blob: bytes, des3_key: bytes, aes_key: bytes, record_id: str) -> bytes:
    # legacy_blob = 8-byte IV || 3DES-CBC ciphertext
    iv, ct = legacy_blob[:8], legacy_blob[8:]
    plaintext = unpad(DES3.new(des3_key, DES3.MODE_CBC, iv=iv).decrypt(ct), 8)

    # Re-seal under AES-256-GCM (128-bit block size, AEAD integrity, bound record ID)
    nonce = os.urandom(12)
    aad = f"v2:aes256gcm:{record_id}".encode()
    return b"\x02" + nonce + AESGCM(aes_key).encrypt(nonce, plaintext, aad)
```

Key migration takeaways:
- **Retire 64-bit ciphers everywhere:** Per NIST SP 800-131A Rev. 2, 3DES is disallowed for encryption after December 31, 2023.
- **Move to 128-bit AEAD blocks:** `AES-256-GCM` pushes the birthday bound to $2^{64}$ blocks (~256 exabytes), while `ChaCha20-Poly1305` eliminates block-boundary collisions altogether.
- **Bind record metadata in AAD:** Prefixing a version byte (`\x02`) and binding `record_id` in AAD prevents cross-row ciphertext replay during migration.

Thanks for reading — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
