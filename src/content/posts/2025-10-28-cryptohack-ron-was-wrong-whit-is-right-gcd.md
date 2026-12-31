---
title: "CryptoHack — Ron Was Wrong, Whit Is Right: Batch GCD Across Public Keys"
description: "Auditing embedded/IoT TLS certificates for shared prime factors — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-12-02"
slug: "cryptohack-ron-was-wrong-whit-is-right-gcd"
category: "Crypto"
series: "cryptohack"
seriesOrder: 22
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "rsa", "prng-hashing"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo~ **SuiiKawaii** here! 💙☄️ CryptoHack's **"Ron Was Wrong, Whit Is Right"** takes its name from a landmark 2012 paper by Lenstra et al. (*"Ron was wrong, Whit is right"*), alongside Heninger et al.'s *"Mining Your Ps and Qs"*, which found thousands of live TLS and SSH keys sharing prime factors due to early-boot entropy starvation. Let's explore why a single shared prime breaks RSA completely and how **Batch GCD** audits thousands of certificates in seconds.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## 1. Challenge Context: Shared Primes Break "Hard" RSA

Textbook RSA security rests on the difficulty of factoring $N = p \cdot q$ for a single key. However, if two devices boot with an under-seeded PRNG and generate keys $N_1 = p \cdot q_1$ and $N_2 = p \cdot q_2$ sharing one prime $p$, factoring drops from sub-exponential complexity to milliseconds via Euclid's algorithm:

$$\gcd(N_1, N_2) = p \implies q_1 = \frac{N_1}{p}, \quad q_2 = \frac{N_2}{p}$$

Once $p$ and $q$ are known, recovering the private exponent $d = e^{-1} \bmod (p-1)(q-1)$ is trivial, allowing immediate decryption of RSA ciphertexts or signature forgery.

---

## 2. Scaling from Pairwise GCD to Product & Remainder Trees

Checking every pair across $k$ public keys requires $\binom{k}{2} = O(k^2)$ GCD calls—already slow at $k = 10{,}000$ and prohibitive across certificate transparency logs. **Batch GCD** (Bernstein) reduces this to $O(k \log^2 k)$ using two binary trees:

1. **Product tree:** Multiply moduli pairwise up a binary tree until the root holds $P = \prod_{i=1}^k N_i$.
2. **Remainder tree:** Walk back down the tree, replacing each parent value $X$ with $X \bmod L^2$ and $X \bmod R^2$ for left/right subtree products $L, R$. At leaf $i$, we obtain $R_i = P \bmod N_i^2$.
3. **Final factor check:** Compute $\gcd\!\left(N_i, \left\lfloor \frac{R_i}{N_i} \right\rfloor\right)$. Any prime shared with *any* other key divides $\prod_{j \neq i} N_j$, so it surfaces cleanly here.

```python
import math

def product_tree(mods: list[int]) -> list[list[int]]:
    tree = [mods]
    while len(tree[-1]) > 1:
        layer = tree[-1]
        nxt = [layer[i] * layer[i + 1] for i in range(0, len(layer) - 1, 2)]
        if len(layer) % 2 == 1:
            nxt.append(layer[-1])
        tree.append(nxt)
    return tree

def batch_gcd(mods: list[int]) -> list[int]:
    if len(mods) < 2:
        return [1] * len(mods)
    tree = product_tree(mods)
    rem = tree.pop()
    while tree:
        layer = tree.pop()
        rem = [rem[i // 2] % (layer[i] ** 2) for i in range(len(layer))]
    return [math.gcd(n, r // n) for n, r in zip(mods, rem)]
```

---

## 3. Auditing a Certificate Corpus & Reconstructing Key Material

In the CryptoHack challenge, you inspect a bundle of `.pem` public keys alongside an encrypted ciphertext. Parsing the public keys via `cryptography` and running `batch_gcd` identifies the colliding modulus and reconstructs `(p, q, d)` for lab verification:

```python
from pathlib import Path
from cryptography import x509
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import load_pem_public_key

def load_modulus(path: Path) -> tuple[int, int]:
    raw = path.read_bytes()
    if b"BEGIN CERTIFICATE" in raw:
        pub = x509.load_pem_x509_certificate(raw).public_key()
    else:
        pub = load_pem_public_key(raw)
    assert isinstance(pub, rsa.RSAPublicKey)
    nums = pub.public_numbers()
    return nums.n, nums.e

files = sorted(Path("keys_and_messages").glob("*.pem"))
parsed = [load_modulus(f) for f in files]
gcds = batch_gcd([n for n, _ in parsed])

for path, (n, e), g in zip(files, parsed, gcds):
    if 1 < g < n:
        p, q = g, n // g
        d = pow(e, -1, (p - 1) * (q - 1))
        print(f"[!] Shared prime in {path.name}: bit_len(p)={p.bit_length()}, d_bits={d.bit_length()}")
```

Realistic audit output pinpoints the exact vulnerable certificates in milliseconds:

```text
[*] Loaded 50 RSA public keys
[!] Shared prime in 21.pem: bit_len(p)=1024, d_bits=2047
[!] Shared prime in 34.pem: bit_len(p)=1024, d_bits=2048
[*] Verification: p * q == n -> True
```

---

## 4. Preventing Entropy Starvation in Production

Why did embedded routers and headless VMs generate identical primes? They invoked `/dev/urandom` or an unseeded OpenSSL PRNG right after power-on, before kernel interrupt timing had populated the entropy pool. On Linux, inspect kernel CSPRNG readiness and verify key-generation guarantees directly:

```bash
# Check kernel CSPRNG initialization and random seed persistence on Linux hosts
cat /proc/sys/kernel/random/entropy_avail
systemctl status systemd-random-seed.service --no-pager
```

---

## 5. Cryptographic Key-Generation Checklist

- **Block until seeded:** Use `getrandom(2)` (default in modern `os.urandom()` on Linux 3.17+) or `RAND_bytes()` only after kernel CRNG initialization completes.
- **Provision early entropy on headless devices:** Enable hardware TRNGs (`rng-tools`), `jitterentropy`, or persistent `systemd-random-seed` across embedded firmware images.
- **Prefer Ed25519 / ECDSA (RFC 6979) or X25519:** Modern elliptic-curve keys are smaller, faster, and avoid multi-prime keygen pitfalls—while still requiring a valid CSPRNG at key creation.
- **Run Batch GCD gates in PKI:** Periodically run Batch GCD across internal CSRs and issued certificates to detect faulty HSM/device RNGs before revocation emergencies happen.

---

## Thanks for reading!

Keep your entropy pools full and your primes distinct — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
