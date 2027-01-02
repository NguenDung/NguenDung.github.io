---
title: "Dreamhack — RSA Common Modulus & CRT Fault Safety"
description: "Never sharing an RSA modulus across distinct keypairs and verifying CRT outputs — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-06-03"
slug: "dreamhack-crypto-rsa-common-modulus-and-crt"
category: "Crypto"
series: "dreamhack"
seriesOrder: 12
difficulty: "Intermediate"
tags: ["dreamhack", "crypto", "rsa", "modular-arithmetic"]
officialUrl: "https://dreamhack.io/"
featured: false
comments: true
readingTime: 5
---

Konbanwa, stargazers — **SuiiKawaii** here! 👋✨ Today we are unpacking **Dreamhack — RSA Common Modulus & CRT Fault Safety**, exploring two classic number-theoretic failures in RSA deployments: reusing a single modulus $N = p \cdot q$ across keypairs, and returning RSA-CRT computations without verifying the recombined result.

![Suisei Intro](/assets/images/aboutme/suisei.gif)

---

## Failure Mode 1: Sharing an RSA Modulus Across Keypairs

Suppose an engineer generates one large RSA modulus $N = p \cdot q$ and issues two different public exponents $(e_1, N)$ and $(e_2, N)$ to Alice and Bob to "save prime generation time." That breaks confidentiality in **two** ways:

1. **Internal factorization by keyholders:** Knowing any $(e_1, d_1)$ lets Alice compute $k = e_1 d_1 - 1$, which is a multiple of $\phi(N)$. Using Miller's randomized factoring algorithm, Alice recovers $p$ and $q$ in milliseconds and derives Bob's private key $d_2$.
2. **External Common Modulus Attack (no private key needed):** If the *same* textbook message $m$ is encrypted under both $(e_1, N)$ and $(e_2, N)$ where $\gcd(e_1, e_2) = 1$, an eavesdropper holding $(c_1, c_2)$ uses the Extended Euclidean Algorithm to find integers $a, b$ satisfying $a e_1 + b e_2 = 1$, then computes:

$$c_1^a \cdot c_2^b \equiv (m^{e_1})^a \cdot (m^{e_2})^b \equiv m^{a e_1 + b e_2} \equiv m \pmod{N}$$

```python
import math

def egcd(a: int, b: int) -> tuple[int, int, int]:
    if a == 0:
        return b, 0, 1
    g, y, x = egcd(b % a, a)
    return g, x - (b // a) * y, y

def common_modulus_recover(c1: int, e1: int, c2: int, e2: int, n: int) -> int:
    g, a, b = egcd(e1, e2)
    assert g == 1, "Exponents must be coprime"
    # Negative Bezout coefficient requires modular inverse modulo n
    part1 = pow(c1, a, n) if a >= 0 else pow(pow(c1, -1, n), -a, n)
    part2 = pow(c2, b, n) if b >= 0 else pow(pow(c2, -1, n), -b, n)
    return (part1 * part2) % n

# Demo on toy 512-bit-style modulus
p, q = 1000000007, 1000000009
n = p * q
m = 133742069
e1, e2 = 17, 65537
c1, c2 = pow(m, e1, n), pow(m, e2, n)
assert common_modulus_recover(c1, e1, c2, e2, n) == m
print("Recovered plaintext via Bezout identity:", m)
```

---

## Failure Mode 2: RSA-CRT & the Bellcore Fault Attack

To speed up decryption and signing by ~4x, real RSA implementations use the **Chinese Remainder Theorem (CRT)** via Garner's formula, storing $(p, q, d_p, d_q, q_{\text{inv}})$ where $d_p = d \bmod (p-1)$, $d_q = d \bmod (q-1)$, and $q_{\text{inv}} = q^{-1} \bmod p$:

$$m_p = m^{d_p} \bmod p, \quad m_q = m^{d_q} \bmod q, \quad h = q_{\text{inv}}(m_p - m_q) \bmod p, \quad s = m_q + h \cdot q$$

If a transient fault (voltage glitch, cosmic-ray bit flip, or corrupted arithmetic in a buggy library) alters $m_q$ to $\tilde{m}_q \neq m_q$ while $m_p$ stays intact, the output signature $\tilde{s}$ satisfies:
- $\tilde{s}^e \equiv m \pmod{p}$ (so $p$ divides $\tilde{s}^e - m$),
- $\tilde{s}^e \not\equiv m \pmod{q}$ (so $q$ does **not** divide $\tilde{s}^e - m$).

Taking a single GCD immediately factors $N$: $\gcd(\tilde{s}^e - m, N) = p$.

```python
import math

def rsa_crt_sign_faulty(m: int, p: int, q: int, d: int, inject_fault: bool = False) -> int:
    dp = d % (p - 1)
    dq = d % (q - 1)
    qinv = pow(q, -1, p)

    mp = pow(m, dp, p)
    mq = pow(m, dq, q)
    if inject_fault:
        mq ^= 1  # Single-bit glitch during mod-q exponentiation

    h = (qinv * (mp - mq)) % p
    return mq + h * q

p, q = 1000000007, 1000000009
n, phi = p * q, (p - 1) * (q - 1)
e = 65537
d = pow(e, -1, phi)
msg = 987654321

s_fault = rsa_crt_sign_faulty(msg, p, q, d, inject_fault=True)
recovered_p = math.gcd(pow(s_fault, e, n) - msg, n)
assert recovered_p == p
print(f"Bellcore attack factored p = {recovered_p}")
```

---

## Defensive Reference: Verification & Key Audits

Never release an RSA-CRT signature without re-verifying it against $(e, N)$, and always use randomized padding (**RSA-PSS** for signatures, **RSA-OAEP** for encryption) with distinct primes per keypair.

```python
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, rsa

def safe_crt_sign(private_key: rsa.RSAPrivateKey, data: bytes) -> bytes:
    sig = private_key.sign(
        data,
        padding.PSS(mgf=padding.MGF1(hashes.SHA256()), salt_length=padding.PSS.MAX_LENGTH),
        hashes.SHA256(),
    )
    # Verify signature before returning to defend against CRT computation faults
    private_key.public_key().verify(
        sig,
        data,
        padding.PSS(mgf=padding.MGF1(hashes.SHA256()), salt_length=padding.PSS.MAX_LENGTH),
        hashes.SHA256(),
    )
    return sig
```

You can also audit existing PEM keys in seconds with OpenSSL to ensure distinct moduli across services and valid CRT parameters:

```bash
# Confirm two certificates/keys do NOT share a modulus N
openssl rsa -in service_a.key -modulus -noout
openssl rsa -in service_b.key -modulus -noout

# Validate internal RSA-CRT consistency (n == p*q, d*e == 1 mod phi, iqmp)
openssl rsa -in service_a.key -check -noout
```

- **Generate fresh primes $(p, q)$ per keypair** — never vary only $e$ on a shared $N$.
- **Verify every CRT output** (`s^e mod N == padded_m`) before transmitting it, or rely on modern libraries (OpenSSL, BoringSSL, Go `crypto/rsa`) that enforce CRT fault checks by default.
- **Prefer Ed25519 / ECDSA (P-256) or RSA-PSS / RSA-OAEP** over raw modular exponentiation in new designs.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)
