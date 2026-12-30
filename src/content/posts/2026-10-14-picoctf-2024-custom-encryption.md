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
readingTime: 4
---

# picoCTF 2024 — Custom Encryption

Halloo **SuiiKawaii** dessu!! Today we're tackling **picoCTF 2024 — Custom Encryption**, a fun Cryptography challenge proving rule #1 of crypto engineering: **never roll your own cipher!!**

![Suisei Crypto](/assets/images/picoctf/suisei-4.gif)

## Task

> *"Can you get sense of this code file and write the function that will decode the given encrypted file content."*

You receive two files:
1. **`custom_encryption.py`** — the encryption source code.
2. **`enc_flag`** — the output containing `a`, `b`, and the integer list `cipher = [...]`.

---

## A little bit of Theory

Reading `custom_encryption.py` reveals a **3-stage encryption pipeline**:

1. **Diffie-Hellman Key Exchange (with leaked secrets!):**
   - Public parameters `p = 97` and `g = 31` are hardcoded.
   - Both private exponents `a` and `b` are printed right inside `enc_flag`!
   - The shared secret is simply:
     `shared_key = pow(pow(g, a, p), b, p)` (or equivalently `pow(g, a * b, p)`).
2. **Stage 1 — `dynamic_xor_encrypt(plaintext, text_key)`:**
   - Reverses `plaintext` (`plaintext[::-1]`).
   - XORs each character `i` against the repeating static string `text_key = "trudeau"`.
3. **Stage 2 — `encrypt(semi_cipher, shared_key)`:**
   - Multiplies each character's ASCII code (`ord(c)`) by `shared_key * 311` and appends the integer to `cipher`.

Every single step is **100% deterministic and directly invertible** once you work backwards!

---

## Solution

### 1. Inspect the given parameters

Check `enc_flag`:

```bash
cat enc_flag
# a = 88
# b = 26
# cipher is: [ ... list of integers ... ]
```

*(Replace `a`, `b`, and `cipher` below with the exact values from your `enc_flag` file.)*

### 2. Invert the pipeline in reverse order

To decrypt, we simply undo Stage 2 first, then undo Stage 1:

1. Recompute `u = pow(g, a, p)` and `shared_key = pow(u, b, p)`.
2. For every integer `n` in `cipher`, compute `chr(n // (shared_key * 311))` to recover `semi_cipher`.
3. XOR every character `i` of `semi_cipher` with `ord("trudeau"[i % len("trudeau")])` (since XOR is its own inverse: `(x ^ k) ^ k == x`).
4. Reverse the resulting string (`[::-1]`) to restore the original orientation!

### 3. Write the Python decryptor

Save this as `solve.py`:

```python
p = 97
g = 31
text_key = "trudeau"

# Paste values from your enc_flag file:
a = 88
b = 26
cipher = [
    # ... paste the full integer list from enc_flag here ...
]

def decrypt(cipher_list, a_val, b_val):
    u = pow(g, a_val, p)
    shared_key = pow(u, b_val, p)

    # Undo Stage 2: divide by (shared_key * 311)
    semi_cipher = "".join(chr(val // (shared_key * 311)) for val in cipher_list)

    # Undo Stage 1: XOR with repeating key, then reverse string
    xored = []
    for i, ch in enumerate(semi_cipher):
        k = text_key[i % len(text_key)]
        xored.append(chr(ord(ch) ^ ord(k)))

    return "".join(xored)[::-1]

print(decrypt(cipher, a, b))
```

Run it:

```bash
python3 solve.py
# picoCTF{custom_d2cr0pt6d_...}
```

---

## Troubleshooting & Defense

- **Getting garbled ASCII?** Double-check whether `shared_key == 0` (unlikely for prime `p = 97`, `g = 31`) and verify you reversed the string **after** XORing, not before — because `dynamic_xor_encrypt` reversed the plaintext *before* indexing `text_key`.
- **Why this fails in real life:**
  1. A 7-bit prime `p = 97` can be brute-forced instantaneously even without leaking `a` and `b`.
  2. Scalar multiplication of ASCII values leaks plaintext structure via GCD (`math.gcd(*cipher)` immediately exposes `shared_key * 311`!).
  3. Real systems should use vetted authenticated encryption like **AES-GCM** or **ChaCha20-Poly1305** with proper 2048+ bit DH / X25519 key exchange.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
