---
title: "CryptoHack — Modern AEAD Deep Dive: AES-GCM, Nonce Discipline & ChaCha20-Poly1305"
description: "Comparing AES-GCM and ChaCha20-Poly1305 internals, GHASH authentication tags, 96-bit nonce uniqueness rules, and XChaCha20 for random nonces."
pubDate: "2026-02-04"
slug: "cryptohack-aead-gcm-and-chacha20-design"
category: "Crypto"
series: "cryptohack"
seriesOrder: 13
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "aes", "xor", "prng-hashing"]
featured: false
comments: true
readingTime: 5
---

Halloo — **SuiiKawaii** here! 👋✨ Today we are diving into **Modern AEAD Design**, comparing **AES-GCM** and **ChaCha20-Poly1305** from the inside out so those "why did a single reused nonce shatter everything?" CryptoHack challenges make total sense. Grab a coffee and let's trace the algebra behind GHASH tags, 96-bit nonce limits, and XChaCha20!

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## Why AEAD Replaced Raw Block Modes

Before Authenticated Encryption with Associated Data (**AEAD**), developers routinely bolted raw AES-CBC or AES-CTR together without authentication—or built fragile Encrypt-then-MAC pipelines with mismatched keys or unauthenticated headers. Unauthenticated CTR mode turns ciphertext bit-flips into predictable plaintext XOR changes, while CBC without a MAC invites padding-oracle decryption.

AEAD solves both confidentiality and integrity in one primitive:

- **Confidentiality:** Plaintext $P$ is encrypted under key $K$ and nonce $N$ into ciphertext $C$.
- **Authenticity (Tag $T$):** A MAC tag covers **both** $C$ and cleartext **Associated Data (AAD)**—such as protocol versions, tenant IDs, or packet sequence numbers—so an attacker cannot transplant a valid ciphertext into another context.

---

## Inside AES-GCM & Joux's "Forbidden Attack"

**AES-GCM** (NIST SP 800-38D) pairs **AES-CTR** with **GHASH**, a universal hash operating over the binary finite field $\text{GF}(2^{128})$.

1. The authentication subkey is derived once per key as $H = \text{AES}_K(0^{128})$.
2. For a standard 96-bit (12-byte) nonce $N$, the initial counter block is $J_0 = N \parallel 0^{31} 1$. Encryption starts at $\text{inc}_{32}(J_0)$.
3. GHASH evaluates a polynomial in $H$ over $\text{GF}(2^{128})$ across AAD blocks $A_i$, ciphertext blocks $C_i$, and their 64-bit lengths $L$:
   $$\text{GHASH}_H(A, C) = \sum_{i=1}^{m} X_i \cdot H^{m+1-i}$$
4. Finally, the tag is blinded by encrypting $J_0$:
   $$T = \text{GHASH}_H(A, C) \oplus \text{AES}_K(J_0)$$

Notice why **nonce reuse under AES-GCM is catastrophic**. Suppose the same $(K, N)$ encrypts two plaintexts $P_1, P_2$ with empty AAD. First, the CTR keystream cancels out, leaking $P_1 \oplus P_2 = C_1 \oplus C_2$. Worse still, because $J_0$ is identical in both calls, the blinding mask $\text{AES}_K(J_0)$ **cancels completely** when we XOR the two tags:

$$T_1 \oplus T_2 = \text{GHASH}_H(A_1, C_1) \oplus \text{GHASH}_H(A_2, C_2)$$

That single equation is a low-degree polynomial in $\text{GF}(2^{128})$ whose root is the secret authentication key $H$. Once $H$ is recovered, an attacker can forge valid authentication tags for arbitrary ciphertexts under that nonce without knowing $K$.

```python
import os
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

key = AESGCM.generate_key(bit_length=256)
aesgcm = AESGCM(key)
nonce = os.urandom(12)

aad_v1 = b"tenant=starlight;role=viewer;v=1"
ct = aesgcm.encrypt(nonce, b"session_token=suisei_8821", aad_v1)

# Decryption succeeds only when key, nonce, ciphertext, AND AAD match exactly
assert aesgcm.decrypt(nonce, ct, aad_v1) == b"session_token=suisei_8821"

# Context transplant (changing tenant/role in AAD) triggers InvalidTag
try:
    aesgcm.decrypt(nonce, ct, b"tenant=starlight;role=admin;v=1")
except InvalidTag:
    print("[+] Context transplant blocked: GHASH mismatch raised InvalidTag")
```

```text
[+] Context transplant blocked: GHASH mismatch raised InvalidTag
```

---

## ChaCha20-Poly1305 & XChaCha20 for Random Nonces

**ChaCha20-Poly1305** (RFC 8439) replaces AES and binary-field GHASH with two software-friendly, constant-time primitives:

- **ChaCha20:** An ARX (Add-Rotate-XOR) stream cipher taking a 256-bit key, a 32-bit block counter, and a 96-bit nonce. Because it uses no S-box lookup tables, it resists cache-timing side channels even on CPUs without AES-NI hardware acceleration.
- **Poly1305:** Computes a one-time MAC modulo the prime $2^{130} - 5$. Crucially, the first 32 bytes of ChaCha20 block `0` become the **ephemeral one-time Poly1305 key** $(r, s)$, while payload encryption begins at block `1`.

Even with a clean implementation, **96-bit nonces have a birthday bound**: if stateless distributed workers pick 96-bit nonces with `os.urandom(12)`, collision probability crosses $2^{-32}$ after roughly $2^{32}$ ($\approx 4.3 \times 10^9$) messages under one key. NIST SP 800-38D explicitly caps random 96-bit AES-GCM invocations at $2^{32}$ per key.

When you cannot coordinate a monotonic counter across microservices, reach for **XChaCha20-Poly1305** (or **AES-GCM-SIV**, RFC 8452). XChaCha20 applies **HChaCha20** to the key and the first 128 bits of a **192-bit (24-byte) nonce** to derive a per-message subkey, leaving the remaining 64 bits for ChaCha20—pushing random nonce collision risk safely out of reach.

```python
import os
from cryptography.hazmat.primitives.ciphers.aead import ChaCha20Poly1305
from nacl.bindings import (
    crypto_aead_xchacha20poly1305_ietf_encrypt,
    crypto_aead_xchacha20poly1305_ietf_decrypt,
)

# 1. RFC 8439 ChaCha20-Poly1305 (96-bit nonce -> ideal with monotonic counters)
k_chacha = ChaCha20Poly1305.generate_key()
ctr_nonce = (1).to_bytes(12, "big")
aad = b"proto=v2;stream=telemetry"
blob_rfc = ChaCha20Poly1305(k_chacha).encrypt(ctr_nonce, b"sensor=ok", aad)

# 2. XChaCha20-Poly1305 (192-bit random nonce -> safe for stateless workers)
k_xchacha = os.urandom(32)
rand_nonce_192 = os.urandom(24)
blob_x = crypto_aead_xchacha20poly1305_ietf_encrypt(b"sensor=ok", aad, rand_nonce_192, k_xchacha)
pt_x = crypto_aead_xchacha20poly1305_ietf_decrypt(blob_x, aad, rand_nonce_192, k_xchacha)
assert pt_x == b"sensor=ok"
print(f"RFC8439 len={len(blob_rfc)}B | XChaCha20 len={len(blob_x)}B (tag=16B)")
```

---

## Engineering Nonce Discipline in Production

Do not rely on developer memory to prevent nonce collisions—enforce it in the wrapper layer:

```python
import os
from dataclasses import dataclass, field
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

@dataclass
class DeterministicGCMBox:
    key: bytes
    sender_id: bytes  # 4-byte unique worker ID
    counter: int = field(default=0, init=False)

    def __post_init__(self):
        if len(self.sender_id) != 4:
            raise ValueError("sender_id must be exactly 4 bytes")
        self._aead = AESGCM(self.key)

    def seal(self, plaintext: bytes, aad: bytes) -> tuple[bytes, bytes]:
        if self.counter >= (1 << 63):
            raise RuntimeError("Key rotation required before counter exhaustion")
        nonce = self.sender_id + self.counter.to_bytes(8, "big")
        self.counter += 1
        return nonce, self._aead.encrypt(nonce, plaintext, aad)
```

### Hardening Checklist
- **Bind all metadata into AAD:** Include key version, tenant ID, algorithm identifier, and message sequence number in `aad` so ciphertexts cannot be replayed across contexts.
- **Keep IVs strictly 96 bits for AES-GCM:** Non-12-byte IVs force an extra GHASH step to compute $J_0$, adding overhead and another collision surface.
- **Rotate keys early:** Enforce hard invocation limits well below $2^{32}$ for random 96-bit nonces, or adopt 192-bit XChaCha20-Poly1305 / AES-GCM-SIV for stateless architectures.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
