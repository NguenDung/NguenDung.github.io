---
title: "picoCTF 2024 — RSA Oracle: Multiplicative Homomorphism & OAEP Padding"
description: "Why textbook unpadded RSA decryption oracles leak plaintexts via `c * 2^e mod n` blinding and how RSA-OAEP eliminates malleability."
pubDate: "2025-04-10"
slug: "picoctf-2024-rsa-oracle-and-chosen-ciphertext"
category: "Crypto"
series: "picoctf"
seriesOrder: 41
difficulty: "Intermediate"
tags: ["picoctf","crypto","rsa","modular-arithmetic","automation"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 5
---

Konbanwa, stargazers — **SuiiKawaii** here! ✨ Textbook RSA looks deceivingly solid on paper, yet a single unauthenticated decryption oracle turns it inside out with elementary modular arithmetic. Today we're dissecting **picoCTF 2024 — RSA Oracle**, walking through how multiplicative homomorphism defeats ciphertext blocklists and why **RSA-OAEP** is non-negotiable in real cryptographic engineering.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Challenge Context & Asset Layout

In classic RSA oracle scenarios, you receive two artifacts alongside a live network service:

1. `secret.enc` — a file encrypted symmetrically (commonly AES-256-CBC via OpenSSL) using a secret passphrase.
2. `password.enc` — the decimal integer ciphertext $c = m^e \bmod n$ representing that passphrase encrypted under the service's RSA public key.

When you connect to the oracle, it offers two operations: **encrypt** arbitrary short strings and **decrypt** user-supplied ciphertexts—except it refuses to decrypt `password.enc` directly. On the surface, blocking the target ciphertext $c$ feels like a reasonable guard. Mathematically, it solves nothing.

---

## Why Textbook RSA Leaks Under Chosen-Ciphertext Queries

Unpadded ("textbook") RSA encryption computes $E(m) = m^e \bmod n$, and decryption computes $D(c) = c^d \bmod n$. Because exponentiation distributes over multiplication modulo $n$, the scheme is **multiplicatively homomorphic**:

$$
E(m_1) \cdot E(m_2) \equiv m_1^e \cdot m_2^e \equiv (m_1 \cdot m_2)^e \equiv E(m_1 \cdot m_2 \bmod n) \pmod n
$$

Even if you do not know $(n, e)$ ahead of time—or only have access to the encryption oracle—you can pick any small blinding factor $r$ (such as $r = 2$, or `b"\x02"`), ask the oracle for $E(r)$, and submit a blinded ciphertext:

$$
c' = (c \cdot E(r)) \bmod n
$$

Because $c' \neq c$, the naive blocklist lets it through. The decryption oracle computes:

$$
m' = D(c') = (c')^d \equiv (m^e \cdot r^e)^d \equiv m \cdot r \pmod n
$$

Notice a subtle implementation detail in many CTF oracles: if the oracle does not even print $n$ directly, choosing $r = 2$ (whose integer value is simply `2`) means $m' = 2m$ whenever $2m < n$. Since a 2048-bit modulus $n$ dwarfs a short ASCII passphrase $m$, $2m$ never wraps around $n$—so `m = m' // 2` recovers the integer plaintext even without knowing $n$. When $n$ *is* known, the exact modular inverse works for any blinding factor $\gcd(r, n) = 1$:

```python
def textbook_rsa_blind_demo():
    p, q = 1000000007, 1000000009
    n, e = p * q, 65537
    d = pow(e, -1, (p - 1) * (q - 1))

    secret = b"starry"
    c = pow(int.from_bytes(secret, "big"), e, n)

    # Blinding with r = 2 produces c_blinded != c
    r = 2
    c_blinded = (c * pow(r, e, n)) % n
    m_blinded = pow(c_blinded, d, n)
    m = (m_blinded * pow(r, -1, n)) % n
    print(m.to_bytes((m.bit_length() + 7) // 8, "big"))
```

---

## Step-by-Step Verification & Passphrase Recovery

Against a local or authorized lab instance of the oracle, you automate the two-step query: first encrypt a single-byte `\x02` (`ord('\x02') == 2`) to obtain $c_2 = 2^e \bmod n$, multiply it with `password.enc`, and query decrypt on the product. Because the server returns the decrypted integer in hex or decimal depending on the prompt, converting back to ASCII reveals the OpenSSL passphrase cleanly:

```python
from pathlib import Path

def recover_passphrase(io, password_enc_path: str, modulus_n: int | None = None) -> bytes:
    c = int(Path(password_enc_path).read_text().strip())

    # Encrypt 0x02 to get c_two = 2^e mod n, then blind target ciphertext
    io.sendlineafter(b"Choice:", b"E")
    io.sendlineafter(b"message:", b"\x02")
    c_two = int(io.recvline_contains(b"Ciphertext").split()[-1])

    c_blinded = (c * c_two) % modulus_n if modulus_n else (c * c_two)
    io.sendlineafter(b"Choice:", b"D")
    io.sendlineafter(b"ciphertext:", str(c_blinded).encode())
    m_blinded = int(io.recvline_contains(b"Hex").split()[-1], 16)

    m = (m_blinded * pow(2, -1, modulus_n)) % modulus_n if modulus_n else (m_blinded // 2)
    return m.to_bytes((m.bit_length() + 7) // 8, "big")
```

Once the ASCII passphrase is recovered, decrypting the companion AES file is a one-line verification check (matching the cipher mode and KDF specified by the artifact header):

```bash
# Verify OpenSSL salted header first, then decrypt with the recovered passphrase
file secret.enc
openssl enc -aes-256-cbc -d -in secret.enc -out secret.txt -pass file:passphrase.txt
```

If OpenSSL prints a PBKDF2 deprecation warning or decryption fails with `bad decrypt`, inspect whether the artifact was encrypted using legacy EVP_BytesToKey (`-md md5` / `-md sha256`) versus `-pbkdf2`, rather than assuming the recovered passphrase is wrong.

---

## Stopping Malleability with RSA-OAEP

Textbook RSA only achieves **one-wayness** under passive observation—it is neither semantically secure (**IND-CPA**) nor resistant to chosen-ciphertext tampering (**IND-CCA2**). Modern standards (RFC 8017 / PKCS#1 v2.2) wrap RSA encryption in **OAEP (Optimal Asymmetric Encryption Padding)**.

OAEP mixes the plaintext with a fresh random seed using two hash-based mask generation functions (`MGF1`) in a two-round Feistel structure before modular exponentiation. That design gives two critical guarantees:

1. **Randomness:** Encrypting the same message twice yields completely unrelated ciphertexts, preventing equality tests and chosen-plaintext guessing.
2. **Non-malleability:** Multiplying an OAEP ciphertext by $2^e \bmod n$ scrambles the internal label hash and zero-padding structure. Upon decryption, the OAEP unpadding check catches the corruption immediately and aborts without leaking any bytes of the plaintext.

```python
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, rsa

priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
pub = priv.public_key()
oaep = padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None)

ct = pub.encrypt(b"session-key-material", oaep)
n, e = pub.public_numbers().n, pub.public_numbers().e
tampered = ((int.from_bytes(ct, "big") * pow(2, e, n)) % n).to_bytes(256, "big")

try:
    priv.decrypt(tampered, oaep)
except ValueError:
    print("RSA-OAEP rejected the blinded ciphertext cleanly.")
```

---

## Key Takeaways for Cryptographic Systems

- **Never deploy raw/textbook RSA:** Always use `RSA-OAEP` (SHA-256) for encryption and `RSA-PSS` for signatures, or migrate directly to hybrid **KEM + AEAD** constructions (such as X25519 + AES-256-GCM).
- **Avoid decryption oracles entirely:** Never expose endpoints that decrypt caller-supplied ciphertexts and echo plaintext or detailed padding diagnostics. Even subtle timing or error-code differences between PKCS#1 v1.5 padding failures enable Bleichenbacher's adaptive CCA.
- **Authenticate ciphertexts:** Symmetric follow-on encryption like `AES-CBC` without an HMAC or AEAD mode leaves payloads malleable too; prefer `AES-GCM` or `ChaCha20-Poly1305` everywhere.

---

## Thanks for reading!

Keep your primes safe and your padding randomized — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
