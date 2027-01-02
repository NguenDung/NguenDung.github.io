---
title: "CryptoHack — Wiener & Boneh-Durfee: Why Private Exponent d Must Be Full-Size"
description: "Using continued fractions to explain NIST key-generation constraints on RSA d — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-03-08"
slug: "cryptohack-wiener-and-boneh-durfee-small-d"
category: "Crypto"
series: "cryptohack"
seriesOrder: 21
difficulty: "Advanced"
tags: ["cryptohack", "crypto", "rsa", "lattices"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In **CryptoHack — Wiener & Boneh-Durfee**, we examine a tempting RSA micro-optimization that breaks textbook security completely: shrinking the private decryption exponent $d$ (and consequently making $e$ huge) to accelerate RSA signing or decryption on constrained hardware.

![Suisei Intro](/assets/images/wsl/hi.gif)

## The Speed Trap: Shortening d for Faster Decryption

Standard RSA uses a small public exponent like $e = 65537$ ($2^{16} + 1$), which makes $d \equiv e^{-1} \pmod{\varphi(N)}$ roughly full-size ($\approx \log_2 N$ bits). On older embedded devices, developers sometimes reversed the workflow—picking a tiny secret $d$ first and computing $e \equiv d^{-1} \pmod{\varphi(N)}$—so private-key modular exponentiation $m \equiv c^d \pmod N$ would run in a fraction of the multiplications.

That shortcut destroys RSA's hardness assumption. Because $ed - k\varphi(N) = 1$ ties the public $e$ tightly to $\varphi(N)$ whenever $d$ is small, an attacker armed only with $(N, e)$ can recover $d$ and factor $N$ in milliseconds.

## Wiener's Bound ($d < N^{0.25} / 3$) via Continued Fractions

Dividing the RSA key relation $ed - k\varphi(N) = 1$ by $d\varphi(N)$ gives:

$$\frac{e}{\varphi(N)} - \frac{k}{d} = \frac{1}{d\varphi(N)}$$

Since $\varphi(N) = N - (p + q) + 1$ is very close to $N$ ($p + q < 3\sqrt{N}$ for balanced primes), replacing $\varphi(N)$ with the known modulus $N$ leaves a tiny approximation error:

$$\left|\frac{e}{N} - \frac{k}{d}\right| \le \frac{1}{2d^2} \quad \text{whenever } d < \frac{1}{3}N^{1/4}$$

By **Legendre's theorem** on Diophantine approximation, any reduced fraction $k/d$ within $1/(2d^2)$ of $e/N$ **must appear among the convergents** of the continued fraction expansion of $e/N$. Since a $2048$-bit fraction has only $O(\log N)$ convergents, testing every convergent $(k, d)$ takes negligible CPU time.

For each candidate $(k, d)$ with $k > 0$ and $(ed - 1) \bmod k = 0$, compute $\varphi_{\text{cand}} = (ed - 1) / k$ and test whether $p, q$ are integer roots of:

$$x^2 - (N - \varphi_{\text{cand}} + 1)x + N = 0$$

If the discriminant $b^2 - 4N$ is a positive perfect square and $p \cdot q = N$, the modulus is factored.

## Reproducing Wiener Recovery in Pure Python

Let's verify Wiener's attack in an offline lab script using a synthetic 1024-bit RSA modulus with a 200-bit private exponent ($200 < 1024 / 4 = 256$):

```python
import math
from Crypto.Util.number import getPrime, inverse

def continued_fraction(num: int, den: int) -> list[int]:
    quotients = []
    while den:
        q, r = divmod(num, den)
        quotients.append(q)
        num, den = den, r
    return quotients

def convergents(cf: list[int]):
    n0, n1, d0, d1 = 0, 1, 1, 0
    for q in cf:
        n0, n1 = n1, q * n1 + n0
        d0, d1 = d1, q * d1 + d0
        yield n1, d1

def wiener_recover(e: int, n: int) -> tuple[int, int, int] | None:
    for k, d in convergents(continued_fraction(e, n)):
        if k == 0 or (e * d - 1) % k != 0:
            continue
        phi = (e * d - 1) // k
        s = n - phi + 1
        disc = s * s - 4 * n
        if disc >= 0:
            root = math.isqrt(disc)
            if root * root == disc and (s + root) % 2 == 0:
                p, q = (s + root) // 2, (s - root) // 2
                if p * q == n:
                    return d, p, q
    return None

p, q = getPrime(512), getPrime(512)
n, phi = p * q, (p - 1) * (q - 1)
while True:
    d_weak = getPrime(200)
    if math.gcd(d_weak, phi) == 1:
        e_huge = inverse(d_weak, phi)
        break

recovered = wiener_recover(e_huge, n)
assert recovered is not None and recovered[0] == d_weak
print("Recovered weak d bit-length:", recovered[0].bit_length())
```

Sample output from running the local check:

```text
$ python3 wiener_lab.py
Recovered weak d bit-length: 200
```

## Going Beyond Wiener: Boneh-Durfee & Coppersmith Lattices

Closing Wiener's bound at $N^{0.25}$ is **not enough**. In 1999, Boneh and Durfee reformulated $ed = 1 + k(N - (p + q) + 1)$ as a modular bivariate equation:

$$f(x, y) = x(A + y) + 1 \equiv 0 \pmod e, \qquad A = N + 1, \quad y = -(p + q)$$

Using **Coppersmith's method** (building a lattice of shift polynomials $x^i f(x, y)^j e^{m-j}$ and running **LLL** basis reduction to extract short integer vectors that share the root over $\mathbb{Z}$), Boneh and Durfee pushed the fatal threshold up to:

$$d < N^{1 - 1/\sqrt{2}} \approx N^{0.292}$$

```python
# Boneh-Durfee lattice root check (SageMath symbolic formulation)
# Given public (N, e) with e ~ N and |x| < e^delta, |y| < e^0.5:
# Construct shift polynomials g_{i,j} = x^i * f(x,y)^j * e^(m - j)
# and h_{j,k} = y^k * f(x,y)^j * e^(m - j), scale by (X, Y), run LLL(),
# then take Resultant(p1(x, y), p2(x, y), y) to recover x = -k and y = -(p + q).
```

For a 2048-bit key, anything smaller than ~598 bits falls to Boneh-Durfee lattice reduction in seconds.

## NIST SP 800-56B Constraints & CRT Optimization

How do modern TLS/PKI stacks keep RSA signing fast *without* shrinking $d$? They keep $e = 65537$, enforce full-size $d$, and use **Chinese Remainder Theorem (RSA-CRT)** exponents $d_p = d \bmod (p - 1)$ and $d_q = d \bmod (q - 1)$, giving a ~4× speedup safely.

Under **NIST SP 800-56B / FIPS 186-5**, compliant RSA key generators enforce $d > 2^{nlen/2}$ (so at least 1024 bits for RSA-2048):

```python
def validate_rsa_exponents(n: int, e: int, d: int) -> None:
    nlen = n.bit_length()
    if e < 65537 or e % 2 == 0:
        raise ValueError("Public exponent e must be odd and >= 65537")
    if d <= (1 << (nlen // 2)):
        raise ValueError(f"Unsafe private exponent: {d.bit_length()} bits <= N^(1/2) NIST bound")
```

Key defensive takeaways:
- **Never choose small $d$:** Always pick standard $e = 65537$ and compute $d = e^{-1} \bmod \lambda(N)$ so $d \approx N$.
- **Validate imported keys:** Reject keys violating $d > 2^{nlen/2}$ during PKCS#8 / JWK ingestion.
- **Prefer Ed25519 / ECDSA for new systems:** Modern elliptic-curve signatures give tiny keys, fast signing, and zero small-exponent lattice traps.

Thanks for reading — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
