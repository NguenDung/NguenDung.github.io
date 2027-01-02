---
title: "CryptoHack — Symmetry: OFB Mode Keystream Equivalence & IV Uniqueness"
description: "Analyzing stream-like block cipher modes and enforcing fresh CSPRNG nonces — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-02-23"
slug: "cryptohack-symmetry-ofb-keystream-properties"
category: "Crypto"
series: "cryptohack"
seriesOrder: 18
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "aes", "xor"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ In **CryptoHack — Symmetry**, we examine **Output Feedback (OFB)** mode and why a classic structural property of stream-cipher constructions turns an apparently harmless encryption oracle into a full plaintext recovery leak whenever an IV is reused.

![Suisei Intro](/assets/images/aboutme/suisei.gif)

## Why Output Feedback Turns a Block Cipher Into a Stream

Block ciphers like AES operate strictly on fixed 16-byte blocks. Output Feedback (OFB) mode converts AES into a synchronous **stream cipher** by repeatedly encrypting an Initialization Vector (IV) to generate an independent pseudorandom keystream:

$$O_0 = E_K(\text{IV}), \qquad O_i = E_K(O_{i-1}), \qquad C_i = P_i \oplus O_i$$

Because the feedback loop depends *only* on $K$ and $\text{IV}$—never on the plaintext $P_i$ or ciphertext $C_i$—OFB has two notable engineering consequences:
1. **No padding required:** Partial final blocks simply XOR with the leading bytes of the last keystream block $O_n$.
2. **Encryption equals decryption:** Applying the keystream a second time recovers plaintext directly ($P_i = C_i \oplus O_i$), and AES's inverse cipher $D_K$ is never invoked at all.

## Algebraic Symmetry Between Encryption and Decryption

That second property—**involution**—is where the challenge name *Symmetry* comes from. Given a fixed `(key, iv)` pair, calling `encrypt(plaintext, iv)` and `decrypt(ciphertext, iv)` execute the *exact same mathematical operation*: `input ^ keystream(key, iv)`.

Suppose a service exposes two endpoints:
- `encrypt_flag()` which returns `iv || (flag ^ keystream(key, iv))`
- `encrypt(plaintext, iv)` which accepts a **caller-supplied IV** and returns `plaintext ^ keystream(key, iv)`

Because the service does not block callers from passing the flag's `iv` back into `encrypt(plaintext, iv)`, anyone can generate the identical keystream on demand. Submitting all-zero bytes (`00` repeated) yields `0x00 ^ keystream = keystream` directly, or even more cleanly, passing the flag ciphertext *back* into `encrypt(flag_ct, flag_iv)` XORs the keystream out a second time and returns the plaintext flag!

## Tracing the Keystream Reuse Leak Step by Step

Let's model the Symmetry oracle in Python locally to observe keystream equivalence and verify why reusing `(key, iv)` completely collapses confidentiality:

```python
import os
from Crypto.Cipher import AES

KEY = os.urandom(16)
FLAG = b"crypto{ofb_s3ym_keystream_d3m0}"

def encrypt_with_iv(data: bytes, iv: bytes) -> bytes:
    # In OFB, AES encryption and decryption produce the identical keystream
    return AES.new(KEY, AES.MODE_OFB, iv=iv).encrypt(data)

def issue_flag_token() -> tuple[bytes, bytes]:
    iv = os.urandom(16)
    return iv, encrypt_with_iv(FLAG, iv)

flag_iv, flag_ct = issue_flag_token()

# Method 1: query zeros with the same IV to extract the raw keystream
keystream = encrypt_with_iv(b"\x00" * len(flag_ct), flag_iv)
recovered_xor = bytes(a ^ b for a, b in zip(flag_ct, keystream))

# Method 2: exploit OFB symmetry directly by re-encrypting the ciphertext
recovered_sym = encrypt_with_iv(flag_ct, flag_iv)

assert recovered_xor == FLAG and recovered_sym == FLAG
print("Keystream (hex):", keystream.hex()[:32] + "...")
print("Recovered flag :", recovered_sym.decode())
```

Terminal output from running the local verification script:

```text
$ python3 ofb_symmetry_demo.py
Keystream (hex): 9f41c80b7d3e1120a4c789e1502f6b18...
Recovered flag : crypto{ofb_s3ym_keystream_d3m0}
```

Even without an encryption oracle, any two messages $P_1, P_2$ encrypted under the same `(key, iv)` satisfy:

$$C_1 \oplus C_2 = (P_1 \oplus O) \oplus (P_2 \oplus O) = P_1 \oplus P_2$$

In practice, once $P_1 \oplus P_2$ is exposed, crib-dragging known headers (such as `HTTP/1.1` or `{"user":`) unravels both messages. And like raw CBC, OFB also has **no authentication tag**: flipping bit $j$ in $C_i$ flips bit $j$ in $P_i$ with zero error propagation.

## Enforcing Fresh Nonces & Switching to Modern AEAD

Preventing OFB/CTR stream disasters requires both API design discipline and modern primitives:

```python
import os
from cryptography.hazmat.primitives.ciphers.aead import ChaCha20Poly1305

class SecretBox:
    def __init__(self, key: bytes) -> None:
        self._aead = ChaCha20Poly1305(key)

    def seal(self, plaintext: bytes, aad: bytes = b"") -> bytes:
        # Never accept a caller-supplied nonce; mint a fresh 96-bit CSPRNG nonce internally
        nonce = os.urandom(12)
        return nonce + self._aead.encrypt(nonce, plaintext, aad)

    def open(self, token: bytes, aad: bytes = b"") -> bytes:
        if len(token) < 28:  # 12-byte nonce + 16-byte Poly1305 tag minimum
            raise ValueError("Malformed ciphertext token")
        return self._aead.decrypt(token[:12], token[12:], aad)

box = SecretBox(ChaCha20Poly1305.generate_key())
tok = box.seal(b"session-payload", aad=b"service=auth-v1")
assert box.open(tok, aad=b"service=auth-v1") == b"session-payload"
```

Key takeaways when auditing stream-mode cipher codebases:
- **Never expose raw IV parameters** on public encryption APIs; generate nonces inside the sealing function from `os.urandom` or a hardware-backed counter.
- **Avoid OFB in new systems:** OFB has short-cycle edge cases if the IV hits a fixed point and lacks random-access seeking (`CTR`) as well as authentication (`GCM` / `ChaCha20-Poly1305`).
- **Rotate keys before nonce collision bounds:** For random 96-bit nonces in AES-GCM or ChaCha20-Poly1305, rotate keys well below $2^{32}$ encryptions (or use `XChaCha20-Poly1305` with 192-bit nonces).

Thanks for reading — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/protections/sui.gif)
