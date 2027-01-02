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
readingTime: 6
---

Blocking a single target ciphertext on a raw RSA decryption service creates a false sense of security. On paper, refusing to decrypt `password.enc` looks like an access control check; algebraically, unpadded RSA forms a multiplicative group modulo $n$, so an attacker never needs to submit the original ciphertext to learn its plaintext. **picoCTF 2024 — RSA Oracle** demonstrates this failure cleanly by pairing a naive blocklisted oracle with an OpenSSL-encrypted payload, showing why textbook RSA breaks under chosen-ciphertext queries and how **RSA-OAEP** eliminates ciphertext malleability.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## Service Layout & Artifact Structure

The challenge hands you two local files alongside a remote interactive oracle:

1. `secret.enc` — a binary file starting with OpenSSL's 8-byte `Salted__` header followed by an 8-byte salt and AES-256-CBC ciphertext.
2. `password.enc` — a decimal integer representing the RSA ciphertext $c = m^e \bmod n$ of the symmetric passphrase used to encrypt `secret.enc`.

Connecting to the oracle exposes two primitives: `(E)` encrypts an arbitrary short string under $(n, e)$, and `(D)` decrypts a caller-supplied integer using the private exponent $d$—unless the submitted integer equals `password.enc`. Because the server omits the public modulus $n$ from its banner, an initial glance makes blinding look awkward. It isn't.

---

## Multiplicative Homomorphism & Blinding Without Knowing $n$

Textbook RSA defines encryption as $E(m) = m^e \bmod n$ and decryption as $D(c) = c^d \bmod n$. Because modular exponentiation distributes over multiplication, multiplying two ciphertexts multiplies their underlying plaintexts modulo $n$:

$$
E(m_1) \cdot E(m_2) \equiv m_1^e \cdot m_2^e \equiv (m_1 \cdot m_2)^e \equiv E(m_1 \cdot m_2 \bmod n) \pmod n
$$

Even without knowing $(n, e)$, you already possess an encryption oracle. Sending a single byte `\x02` (integer value $r = 2$) to the `(E)` endpoint returns $c_2 = 2^e \bmod n$. Forming a blinded ciphertext $c' = c \cdot c_2$ changes the submitted integer completely, bypassing the equality check against `password.enc`:

```text
  password.enc (c = m^e mod n) ──┐
                                 ├──► c' = c * c_2  ──► Oracle Decrypt (c' != c) ──► m' = 2m mod n
  Oracle Encrypt(0x02) = c_2 ────┘                                                      │
                                                                                        ▼
                                                                             m = m' // 2 (when 2m < n)
```

Notice why omitting $n$ does not stop the attack when $r = 2$. A standard 2048-bit modulus $n \approx 2^{2048}$ dwarfs an ASCII passphrase $m$ (typically 8–32 bytes, or at most $2^{256}$). Because $2m \ll n$, multiplying $m$ by $2$ never wraps around $n$, and multiplying $c \cdot c_2$ without reducing modulo $n$ still satisfies $(c \cdot c_2)^d \equiv c^d \cdot c_2^d \equiv 2m \pmod n$. Integer floor division `m' // 2` recovers the exact passphrase integer without ever extracting $n$.

There are two subtle edge cases to watch for in real implementations:

- **UTF-8 decoding inside the oracle:** If the server tries to `.decode("utf-8")` the decrypted bytes instead of printing raw hex, doubling $m$ shifts every bit left by one—potentially turning valid 7-bit ASCII bytes (`< 0x80`) into invalid UTF-8 continuation bytes (`>= 0x80`) and raising `UnicodeDecodeError`. In that scenario, choose a blinding factor $r$ that keeps bytes valid, or recover $n$ first via $\gcd(E(2)^2 - E(4), E(3)^2 - E(9))$ if encryption output is deterministic.
- **Public modulus size limits:** Sending `c * c_2` unreduced works only if the oracle's parser accepts integers larger than $n$ (Python's `pow(int(x), d, n)` does; fixed-width C/OpenSSL bignum buffers often reject inputs $\ge n$, forcing you to recover $n$ via the GCD trick above).

Here is a self-contained demonstration contrasting the unreduced $r = 2$ shortcut with modular inversion when $n$ is known:

```python
def textbook_rsa_blind_demo():
    p, q = 1000000007, 1000000009
    n, e = p * q, 65537
    d = pow(e, -1, (p - 1) * (q - 1))

    secret = b"starry"
    c = pow(int.from_bytes(secret, "big"), e, n)

    # Blinding with r = 2 produces c_blinded != c; unreduced product still works in pow()
    c_two = pow(2, e, n)
    m_blinded = pow(c * c_two, d, n)

    # When 2*m < n, integer division by 2 works without knowing n; otherwise use pow(2, -1, n)
    m_no_mod = m_blinded // 2
    m_with_mod = (m_blinded * pow(2, -1, n)) % n
    assert m_no_mod == m_with_mod
    print(m_no_mod.to_bytes((m_no_mod.bit_length() + 7) // 8, "big"))
```

---

## Automating Recovery & OpenSSL KDF Pitfalls

In a lab session against a local or authorized service, you automate the two oracle queries, decode the returned hex integer, halve it, and write the recovered ASCII passphrase to disk:

```python
from pathlib import Path

def recover_passphrase(io, password_enc_path: str, modulus_n: int | None = None) -> bytes:
    c = int(Path(password_enc_path).read_text().strip())

    # Encrypt 0x02 to obtain 2^e mod n, then blind the target ciphertext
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

Once you have the passphrase, inspect `secret.enc` before running `openssl enc`. A frequent stumbling block is OpenSSL's key derivation change between versions: OpenSSL 1.1.0 switched the default digest from MD5 to SHA-256, and OpenSSL 1.1.1+ warns if `-pbkdf2` is omitted because legacy `EVP_BytesToKey` uses a single uniterated hash. If decryption throws `bad decrypt` even with the right passphrase, test the legacy KDF flags explicitly:

```bash
# Confirm the Salted__ magic header and 8-byte salt first
xxd -l 16 secret.enc
file secret.enc

# Standard decryption (try -md md5 or -pbkdf2 depending on how the artifact was created)
openssl enc -aes-256-cbc -d -in secret.enc -out secret.txt -pass file:passphrase.txt
openssl enc -aes-256-cbc -d -md md5 -in secret.enc -out secret.txt -pass file:passphrase.txt
```

---

## How RSA-OAEP Destroys Ciphertext Malleability

Textbook RSA achieves only passive one-wayness—it fails both semantic security (**IND-CPA**) and chosen-ciphertext resistance (**IND-CCA2**). RFC 8017 (PKCS#1 v2.2) fixes this with **OAEP (Optimal Asymmetric Encryption Padding)**.

Before modular exponentiation, OAEP pads the message $M$ into a structured data block `DB = lHash || PS || 0x01 || M` (where `lHash` is the hash of an optional label, usually empty, and `PS` is zero bytes), draws a fresh random `seed` of length `hLen`, and runs a two-round Feistel network using a mask generation function (`MGF1`):

1. `maskedDB = DB ^ MGF1(seed, k - hLen - 1)`
2. `maskedSeed = seed ^ MGF1(maskedDB, hLen)`
3. Encode `EM = 0x00 || maskedSeed || maskedDB`, then compute $c = \text{EM}^e \bmod n$.

If an attacker multiplies $c$ by $2^e \bmod n$, the decrypted integer `EM'` shifts or scrambles across both `maskedSeed` and `maskedDB`. During unpadding, recomputing `seed = maskedSeed ^ MGF1(maskedDB, hLen)` produces garbage, which then scrambles `MGF1(seed)` and destroys `lHash`, the zero padding `PS`, and the `0x01` delimiter. The verification step rejects the ciphertext immediately without returning a single plaintext byte.

Note also why migrating to **OAEP** matters more than settling for legacy **PKCS#1 v1.5** encryption padding (`0x00 0x02 || non-zero random padding || 0x00 || M`): even though PKCS#1 v1.5 resists simple $2m$ recovery, any timing difference or error distinction on whether decrypted ciphertexts begin with `0x00 0x02` enables **Bleichenbacher's adaptive chosen-ciphertext attack**, recovering plaintexts or signing messages in thousands to millions of queries.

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

## Production Hardening & Cryptographic Auditing

When reviewing real services or legacy key-wrapping code, check both the padding mode and the error surface:

- **Mandate OAEP or modern KEMs:** Use `RSA-OAEP` with `SHA-256` exclusively for RSA encryption (`RSA-PSS` for signatures), or replace RSA key transport altogether with **HPKE** (`X25519` + `HKDF-SHA256` + `AES-256-GCM`).
- **Eliminate decryption oracles and error differentials:** Never expose an endpoint that decrypts arbitrary caller-supplied blobs and returns plaintext or distinct padding/ASN.1/encoding errors. Return a single constant-time generic failure (`400 Bad Request`).
- **Authenticate symmetric payloads:** `AES-CBC` without an HMAC (Encrypt-then-MAC) remains vulnerable to padding oracle attacks and bit-flipping; standardize on AEAD ciphers like `AES-256-GCM` or `ChaCha20-Poly1305`.
- **Audit repositories for raw or v1.5 RSA:** Scan codebases in CI for `PKCS1v15`, PyCryptodome's unpadded `pow(..., d, n)`, or `RSA/ECB/NoPadding` and `RSA/ECB/PKCS1Padding` in JVM services:

```bash
rg -n "PKCS1v15|PKCS1Padding|NoPadding|pow\([^,]+,\s*d\s*," src/
```

---

## Thanks for reading!

Keep your primes safe and your padding randomized — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/binary/sui.gif)
