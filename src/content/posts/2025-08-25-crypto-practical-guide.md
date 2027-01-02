---
title: "Practical Cryptography for Devs & CTFers: Concepts, Pitfalls, Tools, and Krypton-Inspired Labs"
description: "A hands-on, academically rigorous crypto guide: mental models, formal properties, modern primitives, common mistakes, CLI & Python tooling, and Krypton-style practice labs."
pubDate: "2024-05-14"
slug: "crypto-practical-guide"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "crypto", "classical-cipher", "xor", "prng-hashing", "jwt", "rsa"]
featured: true
comments: true
readingTime: 7
---

<!-- Scripts scoped to this post -->
# Practical Cryptography for Devs & CTFers

Halloo SuiiKawaii dessu! Cryptography topic today so the main reason Cryptography invented is for protects **confidentiality**, **integrity**, and **authenticity**. This post is **hands-on** yet **academically grounded**: you’ll build the right mental models, learn modern primitives, understand formal properties (IND-CPA/CCA, UF-CMA), avoid the classic foot-guns, and practice through **Krypton-style mini labs**.

![Sui](/assets/images/picoctf/suisei-4.gif)

If you plan to tackle Krypton, see my series hub: **[OverTheWire Krypton Overview](/posts/overthewire/krypton-overview/)**.


## Table of Contents
- [1) Threat model & mental model](#sec-model)
- [2) Encoding vs encryption vs hashing vs signing](#sec-compare)
- [3) Classical ciphers (Krypton warm-up)](#sec-classic)
- [4) Symmetric crypto: AES/ChaCha, modes, AEAD, SIV](#sec-symmetric)
- [5) Asymmetric crypto: RSA/ECC, KEX, hybrid](#sec-asymmetric)
- [6) Hashes, MACs, HKDF, password KDFs](#sec-hash-kdf)
- [7) Randomness, IVs/nonces, salts](#sec-random)
- [8) Signatures, PKI, and TLS 1.3 mental model](#sec-sign)
- [9) Provable security (IND-CPA/CCA, UF-CMA) & composition](#sec-prove)
- [10) Side-channels & implementation hygiene](#sec-side)
- [11) Key management & ops (envelope, rotation, KMS)](#sec-km)
- [12) Tools & recipes (OpenSSL, GPG, CyberChef)](#sec-tools)
- [13) Python mini-cookbook (`cryptography`)](#sec-python)
- [14) Krypton-inspired mini labs](#sec-labs)
- [15) Verification harness (inline, copy & run)](#sec-verify)
- [Cheatsheet (algorithms & sizes)](#sec-cheatsheet)
- [Printable 1-page cheatsheet (PNG + PDF)](#sec-cheatpdf)
- [Further reading & references](#sec-res)

---

<a id="sec-model"></a>
## 1) Threat model & mental model

**Threat model checklist** (data lifecycle):
- **At rest**: disks, backups → *envelope encryption* (DEK wrapped by KEK), access controls, audit logs.
- **In transit**: client ↔ server → *TLS 1.3* (ECDHE + AEAD).
- **In use**: process memory → minimize plaintext exposure; consider *streaming APIs*, *TEE* when justified.

**Mental model**:
- Encrypt for **confidentiality**.
- MAC/sign for **integrity + authenticity**.
- Bind context (headers, filenames, version) via **AEAD AAD**.
- Ensure **freshness** (nonces, counters), and **key separation** (HKDF).

<iframe src="https://www.youtube.com/embed/NuyzuNBFWxQ" title="7 Cryptography Concepts EVERY Developer Should Know" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture;" allowfullscreen loading="lazy"></iframe>

**Further references**:
- [Christof Paar — Intro to Cryptography (Lecture 1)](https://www.youtube.com/watch?v=2aHkqB2-46k)
- [Khan Academy: Encryption & public keys](https://www.youtube.com/watch?v=6-JjHa-qLPk)

---

<a id="sec-compare"></a>
## 2) Encoding vs encryption vs hashing vs signing

<div class="md-table table-scroll">
<table>
  <thead><tr><th>Thing</th><th>Reversible?</th><th>Keys?</th><th>Security goal</th><th>Examples</th></tr></thead>
  <tbody>
    <tr><td><strong>Encoding</strong></td><td>Yes</td><td>No</td><td>Representation</td><td>Base64, Hex, URL</td></tr>
    <tr><td><strong>Encryption</strong></td><td>Yes</td><td>Yes</td><td>Confidentiality</td><td>AES-GCM, ChaCha20-Poly1305</td></tr>
    <tr><td><strong>Hash</strong></td><td>No</td><td>No</td><td>Fingerprint</td><td>SHA-256, SHA-3</td></tr>
    <tr><td><strong>MAC</strong></td><td>No</td><td>Yes (shared)</td><td>Integrity+auth</td><td>HMAC-SHA256</td></tr>
    <tr><td><strong>Signature</strong></td><td>Verifiable</td><td>Priv/Public</td><td>Integrity+auth</td><td>Ed25519, RSA-PSS</td></tr>
  </tbody>
</table>
</div>

**Further references**:
- [What is a Cryptographic Hashing Function?](https://www.youtube.com/watch?v=gTfNtop9vzM)
- [Public Key Cryptography — Computerphile](https://www.youtube.com/watch?v=GSIDS_lvRv4)

---

<a id="sec-classic"></a>
## 3) Classical ciphers (Krypton warm-up)

Why they matter: build intuition for **frequency analysis**, **key length discovery**, and **layer peeling** (vibe of Krypton).

- **Caesar/ROT**:
  ```bash
  echo "URYYB JBEYQ" | tr 'A-Z' 'N-ZA-M'   # ROT13
````

* **Affine** `E(x)=(a·x + b) mod 26`, gcd(a,26)=1 → brute a,b is tiny.
* **Vigenère** → Kasiski/Friedman → per-slice frequency.
* **Transposition** → permute columns/rails; look for n-gram anomalies.

<iframe src="https://www.youtube.com/embed/jVpsLMCIB0Y" title="The Unbreakable Kryptos Code" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture;" allowfullscreen loading="lazy"></iframe>

**Further references**:

* [MIT 6.875 L1: Introduction, One-Time Pad](https://www.youtube.com/watch?v=jDsfV2ohFPs&list=PLuNf9_ZXcwkc8hlefskqRnQo40U1QPPmZ)
* [Krypton series overview](/posts/overTheWire-Krypton-Full-Levels-Tutorial/)

---

<a id="sec-symmetric"></a>

## 4) Symmetric crypto: AES/ChaCha, modes, AEAD, SIV

**Modes** (intuition):

* **ECB**: reveals patterns → never for data.
* **CBC**: legacy; IV must be random; padding-oracle risks.
* **CTR**: stream; **never reuse nonce+key**.
* **GCM**: AEAD (confidentiality + integrity) with 96-bit unique nonces.
* **AES-SIV**: misuse-resistant AEAD if nonce uniqueness can’t be guaranteed.

**AEAD & AAD**: bind *context* (headers, filenames, protocol version) so swaps are detected.

```bash
# AES-256-GCM demo
openssl enc -aes-256-gcm -salt -pbkdf2 \
  -in secret.txt -out secret.bin \
  -pass pass:'CorrectHorseBatteryStaple'

openssl enc -d -aes-256-gcm -pbkdf2 \
  -in secret.bin -out secret.txt \
  -pass pass:'CorrectHorseBatteryStaple'
```

<iframe src="https://www.youtube.com/embed/O4xNJsjtN6E" title="AES Explained - Computerphile" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture;" allowfullscreen loading="lazy"></iframe>

**Further references**:

* [How secure is 256-bit security?](https://www.youtube.com/watch?v=S9JGmA5_unY)

---

<a id="sec-asymmetric"></a>

## 5) Asymmetric crypto: RSA/ECC, KEX, hybrid

* **RSA**: use **OAEP** (encryption) and **PSS** (signatures). Never raw RSA.
* **ECC**: **X25519** (key exchange), **Ed25519** (signatures) are excellent defaults.
* **Hybrid** (envelope): generate random AEAD key → encrypt data; wrap the AEAD key with RSA/ECC.

```bash
# GPG mini-demo (hybrid under the hood)
gpg --full-generate-key
gpg --armor --export your@email
gpg --encrypt --armor -r their@email file.txt
gpg --decrypt file.txt.asc
```

<iframe src="https://www.youtube.com/embed/AQDCe585Lnc" title="Asymmetric Encryption — Simply explained" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture;" allowfullscreen loading="lazy"></iframe>

**Further references**:

* [Public Key Cryptography — Computerphile](https://www.youtube.com/watch?v=GSIDS_lvRv4)
* [Diffie-Hellman: How to Share a Secret](https://www.youtube.com/watch?v=85oMrKd8afY)

---

<a id="sec-hash-kdf"></a>

## 6) Hashes, MACs, HKDF, password KDFs

* **Hash**: SHA-256/512, SHA-3; avoid MD5/SHA-1.
* **MAC**: HMAC-SHA256 when not using AEAD.
* **HKDF**: derive *independent* subkeys from one secret (`info` label per use).
* **Passwords**: **Argon2id** (tune memory/time/parallelism), or scrypt/bcrypt; always **unique salt**.

```bash
# Fingerprint
openssl dgst -sha256 my.iso

# Argon2id (if argon2 CLI is available)
echo -n "p@ssw0rd" | argon2 somesalt -id -t 3 -m 16 -p 1
```

**Further references**:

* [What is a Cryptographic Hashing Function?](https://www.youtube.com/watch?v=gTfNtop9vzM)

---

<a id="sec-random"></a>

## 7) Randomness, IVs/nonces, salts

* Use **CSPRNG** (OS RNG, language crypto APIs). Don’t invent RNGs.
* **Nonces**: never reuse with same key (GCM/CTR/ChaCha20-Poly1305). For untrusted counters, consider **AES-SIV**.
* **Salts**: public & unique → defeat precomputation (rainbow tables).

```bash
openssl rand -hex 32
```

**Further references**:

* [MIT 6.875 L1: Introduction, One-Time Pad](https://www.youtube.com/watch?v=jDsfV2ohFPs&list=PLuNf9_ZXcwkc8hlefskqRnQo40U1QPPmZ)

---

<a id="sec-sign"></a>

## 8) Signatures, PKI, and TLS 1.3 mental model

* **Signatures** (UF-CMA): Ed25519 or RSA-PSS.
* **PKI**: CAs sign X.509 certs; clients verify chain, names, usage.
* **TLS 1.3**: ECDHE (FS) → authenticate server via cert → AEAD for data.

<iframe src="https://www.youtube.com/embed/0ctat6RBrFo?start=60" title="What is Public Key Infrastructure (PKI)?" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture;" allowfullscreen loading="lazy"></iframe>

**Further references**:

* [Khan Academy: Encryption & public keys](https://www.youtube.com/watch?v=6-JjHa-qLPk)

---

<a id="sec-prove"></a>

## 9) Provable security (IND-CPA/CCA, UF-CMA) & composition

* **IND-CPA**: indistinguishable under chosen-plaintext attack (semantic secrecy).
* **IND-CCA2**: resists adaptive chosen-ciphertext queries (decryption oracle).
* **UF-CMA**: unforgeability under chosen-message attack (signatures).
* **Composition**: Prefer **AEAD** or **Encrypt-then-MAC**; derive separate keys via **HKDF** labels.

**Further references**:

* [Christof Paar — Lecture 1](https://www.youtube.com/watch?v=2aHkqB2-46k)
* [Your Encryption Isn’t Quantum Safe](https://www.youtube.com/watch?v=ecvCfTPRBrI)

---

<a id="sec-side"></a>

## 10) Side-channels & implementation hygiene

* **Constant-time** operations; avoid secret-dependent branches/array indices.
* Beware **padding oracles**; unify error messages and timing.
* **Microarchitectural leaks** (cache timing, branch prediction) → rely on vetted libs.
* **File formats**: authenticate headers/metadata via AAD; version fields.
* **JWT gotchas**: pin algorithms; strong keys; prefer EdDSA; validate claims/exp/aud.

**Further references**:

* [How secure is 256-bit security?](https://www.youtube.com/watch?v=S9JGmA5_unY)

---

<a id="sec-km"></a>

## 11) Key management & ops (envelope, rotation, KMS)

* **Envelope**: data encrypted by **DEK**; DEK wrapped by **KEK** (KMS/HSM).
* **Rotation**: schedule KEK rotation; re-wrap DEKs; rotate AEAD nonces per key.
* **Access**: least privilege; audit logs; detect anomalies.
* **Secrets hygiene**: avoid hard-coded keys; secret scanning in CI; commit signing.

**Further references**:

* [Tech Talk: What is PKI?](https://www.youtube.com/watch?v=0ctat6RBrFo&t=60s)

---

<a id="sec-tools"></a>

## 12) Tools & recipes (OpenSSL, GPG, CyberChef)

**OpenSSL**

```bash
# Random 32B key (hex)
openssl rand -hex 32

# SHA-256 digest (hex)
openssl dgst -sha256 file.bin

# RSA keypair (use OAEP/PSS in protocols, not raw RSA)
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out rsa.pem
openssl rsa -in rsa.pem -pubout -out rsa.pub
```

**GPG (hybrid)**

```bash
gpg --full-generate-key
gpg --armor --export your@email
gpg --encrypt --armor -r their@email file.txt
gpg --decrypt file.txt.asc
```

**CyberChef**: build pipelines (Base64 → Hex → XOR → ROT) for Krypton-style peeling.

**Further references**:

* [Diffie-Hellman: How to Share a Secret](https://www.youtube.com/watch?v=85oMrKd8afY)

---

<a id="sec-python"></a>

## 13) Python mini-cookbook (`cryptography`)

> Install first: `pip install cryptography`

**AES-GCM (AEAD)**

```python
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from os import urandom

key = AESGCM.generate_key(bit_length=256)   # 32 bytes
aesgcm = AESGCM(key)
nonce = urandom(12)                         # 96-bit unique per encryption
aad = b"header"
pt  = b"secret message"

ct = aesgcm.encrypt(nonce, pt, aad)         # ciphertext || tag
pt2 = aesgcm.decrypt(nonce, ct, aad)        # raises if tag invalid
assert pt2 == pt
```

**HKDF (derive labeled subkeys)**

```python
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives import hashes
from os import urandom

ikm  = urandom(32)
salt = urandom(16)

enc_key = HKDF(algorithm=hashes.SHA256(), length=32, salt=salt, info=b"enc").derive(ikm)
mac_key = HKDF(algorithm=hashes.SHA256(), length=32, salt=salt, info=b"mac").derive(ikm)
```

**Ed25519 signatures**

```python
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

sk = Ed25519PrivateKey.generate()
pk = sk.public_key()

msg = b"sign me"
sig = sk.sign(msg)
pk.verify(sig, msg)   # raises if invalid
```

**X25519 key agreement + AEAD**

```python
from cryptography.hazmat.primitives.asymmetric import x25519
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from os import urandom

a_priv, b_priv = x25519.X25519PrivateKey.generate(), x25519.X25519PrivateKey.generate()
a_pub, b_pub   = a_priv.public_key(), b_priv.public_key()

a_shared = a_priv.exchange(b_pub)
b_shared = b_priv.exchange(a_pub)
assert a_shared == b_shared

key = HKDF(hashes.SHA256(), 32, salt=urandom(16), info=b"x25519-aead").derive(a_shared)
aes = AESGCM(key)
nonce = urandom(12)
ct = aes.encrypt(nonce, b"psst", b"aad")
pt = aes.decrypt(nonce, ct, b"aad")
```

<p class="code-note"><strong>Note:</strong> Store nonces with ciphertext; ensure per-key nonce uniqueness (or use AES-SIV for misuse-resistance).</p>

---

<a id="sec-labs"></a>

## 14) Krypton-inspired mini labs

**Lab A — Encoding stack**
Hex → Base64 → Gunzip.

```bash
xxd -r -p msg.hex > msg.bin
base64 -d msg.b64 > msg.gz
file msg.gz && gunzip msg.gz
```

**Lab B — ROT/Vigenère intuition**
Write a small Caesar brute and eyeball plausible English.

**Lab C — AEAD integrity**
Flip a byte in AES-GCM ciphertext → decryption should fail.

```bash
echo "hello" > p.txt
openssl enc -aes-256-gcm -salt -pbkdf2 -in p.txt -out c.bin -pass pass:pw
printf '\x00' | dd of=c.bin bs=1 seek=10 count=1 conv=notrunc 2>/dev/null
openssl enc -d -aes-256-gcm -pbkdf2 -in c.bin -out x.txt -pass pass:pw || echo "tamper detected"
```

**Lab D — Hash & KDF**
Try Argon2id with different memory/time; chart time vs settings.

---

<a id="sec-verify"></a>

## 15) Verification harness (inline, copy & run)

These tiny harnesses let you **prove** the properties above.

<details>
  <summary><strong>Shell harness (OpenSSL)</strong> — AES-GCM, tamper detection, SHA-256</summary>

```bash
#!/usr/bin/env bash
# crypto_verification_harness.sh
# Quick checks for AES-GCM, tamper detection, and SHA-256.
# Usage: bash crypto_verification_harness.sh

set -euo pipefail

workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' EXIT

echo "[*] Working dir: $workdir"
cd "$workdir"

# 1) Prepare plaintext
echo "hello cryptography" > p.txt

# 2) AES-256-GCM encrypt/decrypt with OpenSSL
echo "[*] AES-GCM encrypt..."
openssl enc -aes-256-gcm -salt -pbkdf2 -in p.txt -out c.bin -pass pass:'pw' >/dev/null 2>&1

echo "[*] AES-GCM decrypt..."
openssl enc -d -aes-256-gcm -pbkdf2 -in c.bin -out d.txt -pass pass:'pw' >/dev/null 2>&1

if diff -q p.txt d.txt >/dev/null; then
  echo "[+] Decryption matches original (confidentiality OK)"
else
  echo "[-] Decrypted text differs!" ; exit 1
fi

# 3) Tamper detection
echo "[*] Tamper ciphertext byte and expect failure..."
printf '\x00' | dd of=c.bin bs=1 seek=10 count=1 conv=notrunc 2>/dev/null
if openssl enc -d -aes-256-gcm -pbkdf2 -in c.bin -out t.txt -pass pass:'pw' >/dev/null 2>&1; then
  echo "[-] Decryption succeeded after tamper (unexpected)!" ; exit 1
else
  echo "[+] Tamper detected (integrity OK)"
fi

# 4) SHA-256 digest
echo "[*] SHA-256 of plaintext:"
openssl dgst -sha256 p.txt

echo "[*] Done."
```

</details>

<details>
  <summary><strong>Python harness</strong> — AES-GCM, HKDF, Ed25519 (<code>cryptography</code>)</summary>

```python
#!/usr/bin/env python3
# crypto_verification_harness.py
# Tests AES-GCM, HKDF, Ed25519 using the 'cryptography' library.
# Usage: python3 crypto_verification_harness.py

import os, sys

try:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
except Exception as e:
    print("[!] Missing dependency 'cryptography'. Install via: pip install cryptography")
    sys.exit(1)

def test_aes_gcm():
    key = AESGCM.generate_key(bit_length=256)
    aes = AESGCM(key)
    nonce = os.urandom(12)
    aad = b"header"
    pt  = b"secret message"
    ct  = aes.encrypt(nonce, pt, aad)
    pt2 = aes.decrypt(nonce, ct, aad)
    assert pt2 == pt
    # tamper
    tampered = bytearray(ct)
    tampered[5] ^= 0xFF
    try:
        aes.decrypt(nonce, bytes(tampered), aad)
        raise AssertionError("Tamper not detected")
    except Exception:
        pass
    print("[+] AES-GCM OK (encrypt/decrypt + tamper detection)")

def test_hkdf():
    ikm  = os.urandom(32)
    salt = os.urandom(16)
    info = b"example-subkey"
    kdf = HKDF(algorithm=hashes.SHA256(), length=32, salt=salt, info=info)
    k1  = kdf.derive(ikm)
    kdf2 = HKDF(algorithm=hashes.SHA256(), length=32, salt=salt, info=info)
    k2   = kdf2.derive(ikm)
    assert k1 == k2
    print("[+] HKDF OK (deterministic for same inputs)")

def test_ed25519():
    sk = Ed25519PrivateKey.generate()
    pk = sk.public_key()
    msg = b"sign me"
    sig = sk.sign(msg)
    pk.verify(sig, msg)
    print("[+] Ed25519 OK (sign/verify)")

def main():
    test_aes_gcm()
    test_hkdf()
    test_ed25519()
    print("[*] All tests passed.")

if __name__ == "__main__":
    main()
```

</details>

---

<a id="sec-cheatsheet"></a>

## Cheatsheet (algorithms & sizes)

<div class="md-table table-scroll">
<table>
  <thead><tr><th>Purpose</th><th>Recommended</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td>Symmetric AEAD</td><td><strong>AES-GCM</strong> (128/256), <strong>ChaCha20-Poly1305</strong>, <strong>AES-SIV</strong></td><td>Prefer AEAD; SIV for misuse-resistance.</td></tr>
    <tr><td>Signatures</td><td><strong>Ed25519</strong>, RSA-PSS (2048+), ECDSA P-256</td><td>Ed25519: simple & robust.</td></tr>
    <tr><td>Key exchange</td><td><strong>X25519</strong>, ECDH P-256</td><td>Use ephemeral keys for FS.</td></tr>
    <tr><td>Hash</td><td><strong>SHA-256/512</strong>, <strong>SHA-3-256</strong></td><td>Avoid MD5/SHA-1.</td></tr>
    <tr><td>HKDF</td><td>HKDF-SHA256</td><td>Separate labels per key use.</td></tr>
    <tr><td>Password KDF</td><td><strong>Argon2id</strong>, scrypt/bcrypt</td><td>Unique salt; tune cost.</td></tr>
    <tr><td>Nonce size</td><td>GCM: 96-bit</td><td>Must be unique per key.</td></tr>
    <tr><td>RSA size</td><td>2048/3072 bits</td><td>Prefer ECC for new designs.</td></tr>
  </tbody>
</table>
</div>

---

<a id="sec-cheatpdf"></a>

## Related Crypto Write-up Indexes

- [OverTheWire Krypton — Complete Walkthrough Index](/posts/overTheWire-Krypton-Full-Levels-Tutorial/)
- [CryptoHack — Complete Applied Crypto Index](/posts/cryptohack-complete-index/)
- [Modern Cryptography Pitfalls for Developers & CTF Players](/posts/modern-cryptography-pitfalls-developers-ctf/)

---

<a id="sec-res"></a>

## Further reading & references

**Video primers (curated)**

* [7 Cryptography Concepts EVERY Developer Should Know](https://www.youtube.com/watch?v=NuyzuNBFWxQ)
* [Lecture 1 — Christof Paar: Introduction to Cryptography](https://www.youtube.com/watch?v=2aHkqB2-46k)
* [MIT 6.875 L1 — Introduction, One-Time Pad](https://www.youtube.com/watch?v=jDsfV2ohFPs&list=PLuNf9_ZXcwkc8hlefskqRnQo40U1QPPmZ)
* [Asymmetric Encryption — Simply Explained](https://www.youtube.com/watch?v=AQDCe585Lnc)
* [Public Key Cryptography — Computerphile](https://www.youtube.com/watch?v=GSIDS_lvRv4)
* [AES Explained — Computerphile](https://www.youtube.com/watch?v=O4xNJsjtN6E)
* [How secure is 256-bit security?](https://www.youtube.com/watch?v=S9JGmA5_unY)
* [Diffie-Hellman: How to Share a Secret](https://www.youtube.com/watch?v=85oMrKd8afY)
* [What is a Cryptographic Hashing Function?](https://www.youtube.com/watch?v=gTfNtop9vzM)
* [Your Encryption Isn’t Quantum Safe](https://www.youtube.com/watch?v=ecvCfTPRBrI)
* [What is PKI?](https://www.youtube.com/watch?v=0ctat6RBrFo&t=60s)
* [The Unbreakable Kryptos Code](https://www.youtube.com/watch?v=jVpsLMCIB0Y)

**Books & formal**

* *Serious Cryptography* — Aumasson
* *Cryptography Engineering* — Ferguson, Schneier, Kohno
* *Introduction to Modern Cryptography* — Katz & Lindell

**Standards & specs**

* RFC 8446 (TLS 1.3) • RFC 5869 (HKDF) • RFC 7748 (X25519) • RFC 8032 (Ed25519) • RFC 5116 (AEAD)
* NIST SP 800-38D (GCM) • NIST SP 800-56A (ECC key establishment) • NIST SP 800-90 (DRBGs)

---


## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/binary/sui.gif)
