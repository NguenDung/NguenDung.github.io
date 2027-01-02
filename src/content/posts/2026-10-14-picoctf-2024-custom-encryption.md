---
title: "picoCTF 2024 — Custom Encryption"
description: "Cryptography walkthrough for picoCTF 2024 Custom Encryption: deriving the Diffie-Hellman shared key and inverting the custom XOR + multiplier cipher in Python."
pubDate: "2025-09-20"
slug: "picoctf-2024-custom-encryption"
category: "Crypto"
series: "picoctf"
seriesOrder: 3
difficulty: "Intermediate"
tags: ["picoctf", "crypto", "diffie-hellman", "xor", "automation", "aes"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 5
---

# picoCTF 2024 — Custom Encryption

In code reviews, "we added Diffie-Hellman before our custom XOR cipher" usually signals a double failure: the key exchange uses parameters too small to resist brute force, and the cipher stage preserves algebraic structure from the plaintext. **picoCTF 2024 — Custom Encryption** is a compact case study in why chaining weak primitives produces zero security—and how easily every layer collapses when analyzed from first principles.

![Suisei Crypto](/assets/images/picoctf/suisei-1.gif)

## Challenge Artifacts

> *"Can you get sense of this code file and write the function that will decode the given encrypted file content."*

The challenge provides two files:
- `custom_encryption.py` — the encryption script containing the key generation and transformation routines.
- `enc_flag` — the captured output showing the exponents `a`, `b`, and the integer list `cipher = [...]`.

---

## Dissecting the Three-Stage Pipeline

Reading `custom_encryption.py` reveals three sequential operations wrapped around a tiny finite field:

1. **Toy Diffie-Hellman Key Exchange (plus leaked private exponents):**
   The script hardcodes prime modulus `p = 97` and generator `g = 31`. Worse, `enc_flag` prints the private exponents `a` and `b` directly! Even if those exponents were withheld, `p = 97` is a 7-bit prime, meaning the entire multiplicative group `Z_97*` has only 96 non-zero elements—brute-forcing `a` or `shared_key` by enumerating `range(1, 97)` takes microseconds. Mathematically, both sides compute `u = pow(g, a, p)` and `v = pow(g, b, p)`, then derive `shared_key = pow(v, a, p) = pow(u, b, p) = pow(g, a * b, p)`.
2. **`dynamic_xor_encrypt(plaintext, text_key)`:**
   Before mixing in any key material, the function reverses the plaintext (`plaintext[::-1]`) and XORs character index `i` of the reversed string against the repeating static key `text_key = "trudeau"` (`i % len(text_key)`). Because `"trudeau"` is only 7 bytes long, every 7th byte in the reversed plaintext shares the exact same XOR mask.
3. **`encrypt(semi_cipher, shared_key)`:**
   Each character of `semi_cipher` is converted via `ord(c)` and multiplied by the constant `shared_key * 311`, producing a list of integers with no padding, initialization vector, nonce, or authentication tag.

```text
Forward:  plaintext ──▶ [::-1] ──▶ XOR "trudeau"[i % 7] ──▶ ord(c) * (shared_key * 311) ──▶ cipher[]
Inverse:  plaintext ◀── [::-1] ◀── XOR "trudeau"[i % 7] ◀── chr(val // (shared_key * 311)) ◀── cipher[]
```

Because each transformation is bijective over printable ASCII (assuming `shared_key != 0`), inverting the pipeline step by step in reverse order recovers the original flag deterministically.

---

## Inverting the Cipher (With and Without `a` and `b`)

First inspect `enc_flag` to grab your instance's exact `a`, `b`, and `cipher` list:

```bash
cat enc_flag
# a = 88
# b = 26
# cipher is: [ ... list of integers ... ]
```

*(Substitute the `a`, `b`, and `cipher` values from your own `enc_flag` file in the script below.)*

What makes this cipher even more fragile is that you do **not** actually need `a`, `b`, or even `p` and `g` to break Stage 2. Every output integer in `cipher` has the form `ord(semi_cipher[i]) * K`, where `K = shared_key * 311` is a single fixed constant across the entire message. Taking the greatest common divisor (`math.gcd(*cipher)`) immediately exposes `K` (or a small multiple of `K` if all `ord(c)` values happen to share a factor like `2`), and dividing out `311` isolates `shared_key` directly. Knowing `a` and `b` simply turns key recovery into one modular exponentiation:

```python
import math

p = 97
g = 31
text_key = "trudeau"

# Values from enc_flag:
a = 88
b = 26
cipher = [
    # ... paste the full integer list from enc_flag here ...
]

def decrypt(cipher_list: list[int], a_val: int, b_val: int) -> str:
    u = pow(g, a_val, p)
    shared_key = pow(u, b_val, p)
    factor = shared_key * 311

    if factor == 0:
        raise ValueError("Degenerate shared_key=0 makes multiplication non-invertible")

    # Sanity-check divisibility (or recover factor via gcd if a/b were unknown)
    assert all(val % factor == 0 for val in cipher_list), (
        f"Unexpected divisor; gcd(cipher)={math.gcd(*cipher_list)}"
    )

    # Undo Stage 2: scalar division recovers semi_cipher characters
    semi_cipher = "".join(chr(val // factor) for val in cipher_list)

    # Undo Stage 1: XOR is an involution, then restore original order
    xored = [
        chr(ord(ch) ^ ord(text_key[i % len(text_key)]))
        for i, ch in enumerate(semi_cipher)
    ]
    return "".join(xored)[::-1]

print(decrypt(cipher, a, b))
```

Run the solver:

```bash
python3 solve.py
# picoCTF{...}
```

If you want to verify the blind-recovery path without touching `a` or `b`, test `k_guess = math.gcd(*cipher)` in Python: whenever the decrypted `semi_cipher` characters fall outside printable ASCII (`0x20`–`0x7e`) or fail the `picoCTF{` prefix check after XORing and reversing, test small divisors `k_guess // d` (for `d` in `1..10`) or loop `shared_key` over `1..96`—the entire search completes in well under a millisecond.

---

## Subtle Pitfalls & Why DIY Crypto Fails in Production

When implementing or auditing similar routines, watch for two common edge cases:

- **Order of reversal vs. XOR indexing:** A frequent bug when writing the inverse is reversing `semi_cipher` *before* XORing with `"trudeau"`. In the forward pass, `dynamic_xor_encrypt` reverses the plaintext *first* and then aligns `text_key[0]` with the last character of the original flag (`}` for `picoCTF{...}`). Your inverse must XOR first (aligning `text_key[i % 7]` identically) and reverse `[::-1]` last.
- **Degenerate `shared_key == 0`:** In `custom_encryption.py`, `p = 97` and `g = 31` are coprime (`gcd(g, p) = 1`), so `shared_key` always lands in `1..96`. In poorly chosen groups where `p` divides `g`, `pow(g, a * b, p) == 0` collapses every ciphertext element to zero and destroys the message irreversibly.

Beyond the toy parameters, this design illustrates four classic cryptographic anti-patterns that security reviewers flag immediately:

1. **Sub-sized algebraic groups:** Secure finite-field Diffie-Hellman requires at least a 2048-bit safe prime (or elliptic-curve X25519), never a 7-bit prime where discrete logarithms fall to a trivial `for` loop.
2. **Homomorphic/linear leaks (`ord(c) * K`):** Multiplying plaintext code points by a fixed constant acts like an unpadded monoalphabetic substitution cipher—identical characters produce identical integers, leaking frequency statistics and allowing `math.gcd` recovery without the key.
3. **Key reuse without a KDF or nonce:** Using the raw DH integer directly and XORing with a 7-byte repeating literal (`"trudeau"`) gives zero semantic security (IND-CPA); encrypting two messages under the same key leaks their XOR difference immediately.
4. **No integrity check (malleability):** Without an authentication tag (HMAC or AEAD tag), an attacker can multiply or alter individual integers in `cipher` undetected before decryption.

In real applications, replace custom combinations with **X25519 / ECDHE** fed into **HKDF-SHA256** and an authenticated cipher such as **AES-256-GCM** or **ChaCha20-Poly1305**, and enforce Semgrep or CodeQL rules in CI that flag raw `pow(g, x, p)` key exchanges and homegrown XOR loops outside vetted cryptographic libraries.

---

## Wrapping Up

Analyzing the inverse mathematically—and verifying invariants like `val % (shared_key * 311) == 0`—makes custom ciphers quick to unwind and easy to recognize during real security reviews.

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/utumno/sui.gif)
