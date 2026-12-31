---
title: "CryptoHack — RSA Common Modulus & Fermat Factoring"
description: "Mathematical analysis of two classic RSA key-generation mistakes: encrypting the same message under coprime exponents with a shared modulus, and choosing primes p, q too close together."
pubDate: "2026-01-19"
slug: "cryptohack-rsa-common-modulus-and-fermat"
category: "Crypto"
series: "cryptohack"
seriesOrder: 10
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "rsa", "modular-arithmetic"]
officialUrl: "https://cryptohack.org/challenges/rsa/"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ Even when `p` and `q` are large 1024-bit primes, subtle mistakes during RSA key generation or multi-recipient encryption let pure number theory break a 2048-bit modulus in milliseconds. Let's analyze the math behind **Fermat's factorization** and the **common modulus attack**, verify both cleanly in Python, and review the modern safeguards that eliminate them.

![Suisei Sparkle](/assets/images/picoctf/suisei-8.gif)

---

## Fermat Factorization When $|p - q|$ Is Small

Every odd composite $n = p \cdot q$ can be written as a difference of two squares by setting $a = \frac{p + q}{2}$ and $b = \frac{|p - q|}{2}$:
$$n = (a - b)(a + b) = a^2 - b^2$$

Notice that $a$ is the arithmetic mean of $p$ and $q$, which is slightly larger than their geometric mean $\sqrt{n}$. Specifically:
$$a - \sqrt{n} = \frac{(\sqrt{p} - \sqrt{q})^2}{2} \approx \frac{(p - q)^2}{8\sqrt{n}}$$

If a flawed key generator sets `q = next_prime(p)` or chooses primes within $\sim 2^{n/4}$ of each other, $b^2 = a^2 - n$ becomes a perfect square after only a handful of increments from $a = \lceil \sqrt{n} \rceil$!

```python
import math

def fermat_factor(n: int) -> tuple[int, int]:
    a = math.isqrt(n) + 1
    b2 = a * a - n
    while math.isqrt(b2) ** 2 != b2:
        a += 1
        b2 = a * a - n
    b = math.isqrt(b2)
    return a - b, a + b
```

---

## Common Modulus Attack via Bézout's Identity

A second classic mistake occurs when an organization reuses the **same modulus $n$** for multiple recipients, assigning each a different public exponent $e_1, e_2$ while secretly computing private exponents $d_1, d_2$ against the shared $\phi(n)$. (Sharing $n$ already breaks confidentiality between keyholders, because anyone holding $(e_1, d_1)$ can factor $n$!)

Even without any private key, an external observer who intercepts the same plaintext $m$ encrypted under two coprime exponents ($\gcd(e_1, e_2) = 1$) can recover $m$ directly. By the Extended Euclidean Algorithm, there exist integers $s_1, s_2$ such that:
$$s_1 e_1 + s_2 e_2 = 1$$

Computing $c_1^{s_1} \cdot c_2^{s_2} \bmod n$ yields:
$$(m^{e_1})^{s_1} \cdot (m^{e_2})^{s_2} \equiv m^{s_1 e_1 + s_2 e_2} \equiv m^1 \equiv m \pmod{n}$$

One of $s_1, s_2$ is negative, so we simply invert that ciphertext modulo $n$ (`pow(c, -1, n)`) before raising it to $|s_i|$ (assuming $\gcd(c, n) = 1$, which holds unless $m$ shares a prime factor with $n$—in which case $\gcd(c, n)$ factors $n$ immediately!).

```python
def egcd(a: int, b: int) -> tuple[int, int, int]:
    if b == 0:
        return a, 1, 0
    g, x1, y1 = egcd(b, a % b)
    return g, y1, x1 - (a // b) * y1

def common_modulus_recover(c1: int, e1: int, c2: int, e2: int, n: int) -> int:
    g, s1, s2 = egcd(e1, e2)
    if g != 1:
        raise ValueError(f"Exponents are not coprime (gcd={g})")
    part1 = pow(c1, s1, n) if s1 >= 0 else pow(pow(c1, -1, n), -s1, n)
    part2 = pow(c2, s2, n) if s2 >= 0 else pow(pow(c2, -1, n), -s2, n)
    return (part1 * part2) % n
```

---

## Reproducible Lab Verification in Python

Let's verify both number-theoretic weaknesses on a controlled lab example:

```python
def next_prime(x: int) -> int:
    x |= 1
    while not all(pow(a, x - 1, x) == 1 for a in (2, 3, 5, 7, 11)):
        x += 2
    return x

# 1) Fermat test with close 256-bit primes
p = next_prime(1 << 255 | 0x1337)
q = next_prime(p + 5000)
fp, fq = fermat_factor(p * q)
assert {fp, fq} == {p, q}

# 2) Common modulus test with coprime e1=17, e2=65537
n = p * q
m = int.from_bytes(b"crypto{common_mod_lab}", "big")
m_rec = common_modulus_recover(pow(m, 17, n), 17, pow(m, 65537, n), 65537, n)
print("Fermat recovered bits:", fp.bit_length(), fq.bit_length())
print("Recovered message:    ", m_rec.to_bytes((m_rec.bit_length() + 7) // 8, "big"))
```

```text
Fermat recovered bits: 256 256
Recovered message:     b'crypto{common_mod_lab}'
```

---

## Key Generation & Padding Safeguards

- **Generate independent CSPRNG primes:** Always sample `p` and `q` independently from an OS CSPRNG (e.g., via `cryptography` or OpenSSL) and enforce standard FIPS 186-5 distance checks ($|p - q| > 2^{n/2 - 100}$).
- **Never share RSA moduli across keypairs:** Every entity must generate its own distinct $(p, q)$ pair; shared moduli let any member factor $n$ and enable common-modulus recovery.
- **Mandate randomized padding (RSA-OAEP):** Using OAEP with SHA-256 injects fresh randomness per encryption, so even encrypting the same plaintext twice produces independent ciphertexts and defeats textbook algebraic attacks.

```python
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, rsa

priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
ct = priv.public_key().encrypt(
    b"session-key-material",
    padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None),
)
```

Until next time — **Otsumachi!!** 💙☄️✨

![Suisei](/assets/images/advice/suihi.gif)
