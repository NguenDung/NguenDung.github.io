---
title: "CryptoHack — Baby-Step Giant-Step (Discrete Log)"
description: "CryptoHack Diffie-Hellman walkthrough: solving small discrete logarithms g^x ≡ h (mod p) in O(sqrt(p)) time using Shank's Baby-Step Giant-Step algorithm."
pubDate: "2026-03-17"
slug: "cryptohack-discrete-log-and-baby-step-giant-step"
category: "Crypto"
series: "cryptohack"
seriesOrder: 8
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "diffie-hellman", "modular-arithmetic", "automation"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 5
---

# CryptoHack — Baby-Step Giant-Step (Discrete Log)

Halloo **SuiiKawaii** dessu!! Diffie–Hellman key exchange hides a secret exponent $x$ inside $h \equiv g^x \pmod p$. If $p$ is a small 32-to-48-bit prime—or if a subgroup order $q$ inside $p - 1$ is small—exhaustive search takes $O(q)$ time, whereas **Shanks' Baby-Step Giant-Step (BSGS)** slashes that to $O(\sqrt{q})$ with a classic space-time tradeoff!

![Suisei](/assets/images/picoctf/suisei-4.gif)

## The Discrete Logarithm Bottleneck

Given a prime $p$, a generator (or element of order $N$) $g$, and a public value $h$, the **Discrete Logarithm Problem (DLP)** asks for the integer $x \in [0, N - 1]$ satisfying:

$$g^x \equiv h \pmod p$$

When $N \approx 2^{40}$, brute-forcing $g^0, g^1, g^2, \dots$ one by one takes roughly a trillion modular multiplications—far too slow in Python. Taking the square root drops $\sqrt{2^{40}} = 2^{20} \approx 1{,}048{,}576$ operations, which finishes in under a second on a laptop!

## Meet-in-the-Middle Algebra (Shanks' Algorithm)

Set $m = \lceil \sqrt{N} \rceil$ (for an unknown generator order modulo prime $p$, using $N = p - 1$ and $m = \lfloor \sqrt{p} \rfloor + 1$ always covers the full group). Any exponent $x \in [0, m^2 - 1]$ can be written uniquely in base $m$ as:

$$x = i \cdot m + j, \qquad 0 \le i, j < m$$

Substitute that decomposition directly into the discrete log equation and rearrange terms:

$$
\begin{aligned}
g^{i \cdot m + j} &\equiv h \pmod p \\
g^j &\equiv h \cdot \left(g^{-m}\right)^i \pmod p
\end{aligned}
$$

Look at how cleanly the variables separate:
1. **Baby Steps**: Precompute a hash table mapping $g^j \bmod p \mapsto j$ for every $j \in [0, m - 1]$.
2. **Giant Steps**: Compute the stride factor $f = g^{-m} \bmod p$ once, then walk $cur_i = h \cdot f^i \bmod p$ for $i = 0, 1, \dots, m - 1$. The first $cur_i$ that appears in the baby-step dictionary yields $x = i \cdot m + j$.

## Python Implementation & Trace on Small Primes

Let us implement BSGS cleanly in Python and verify it against $2^x \equiv 22 \pmod{29}$, where $m = \lfloor \sqrt{29} \rfloor + 1 = 6$ and $2$ is a primitive root modulo $29$:

```python
import math

def bsgs(g: int, h: int, p: int, order: int | None = None) -> int | None:
    """Solve g^x ≡ h (mod p) in O(sqrt(order)) time and memory."""
    n = order if order is not None else p - 1
    m = math.isqrt(n) + 1

    # Baby steps: store earliest j for each value g^j mod p
    baby_steps: dict[int, int] = {}
    val = 1
    for j in range(m):
        baby_steps.setdefault(val, j)
        val = (val * g) % p

    # Giant steps: check h * (g^-m)^i mod p
    inv_gm = pow(g, -m, p)
    cur = h % p
    for i in range(m):
        if cur in baby_steps:
            return i * m + baby_steps[cur]
        cur = (cur * inv_gm) % p

    return None

# Verification on p = 29: 2^26 mod 29 == 22
x = bsgs(2, 22, 29, order=28)
print(f"Found x = {x}, check pow(2, {x}, 29) = {pow(2, x, 29)}")
```

```text
Found x = 26, check pow(2, 26, 29) = 22
```

Let us double-check that trace by hand:
- Baby steps for $j = 0..5$ populate `{1: 0, 2: 1, 4: 2, 8: 3, 16: 4, 3: 5}`.
- Since $2^6 = 64 \equiv 6 \pmod{29}$, the inverse stride is $6^{-1} \equiv 5 \pmod{29}$.
- Giant steps compute $22 \to 23 \to 28 \to 24 \to 4$, hitting `baby_steps[4] == 2` at $i = 4$, giving $x = 4 \cdot 6 + 2 = 26$. Indeed, $2^{14} \equiv -1 \pmod{29}$, so $2^{26} \equiv -(2^{12}) \equiv -(9 \cdot 4) \equiv -36 \equiv 22 \pmod{29}$.

On a 40-bit prime ($p = 2^{40} + 15$, order $\approx 2^{40}$), the same function resolves the secret exponent in less than a second:

```python
p40 = (1 << 40) + 15  # 41-bit prime: 1099511627791
g40 = 2
secret = 987654321012
h40 = pow(g40, secret, p40)

recovered = bsgs(g40, h40, p40)
assert recovered is not None and pow(g40, recovered, p40) == h40
print(f"40-bit DLP solved: pow(2, {recovered}, p40) == h40")
```

## Pairing BSGS with Pohlig–Hellman on Smooth Orders

BSGS requires $O(\sqrt{N})$ RAM as well as time, which caps pure BSGS around $N \approx 2^{48}$–$2^{52}$ on a normal machine (larger problems switch to **Pollard's Kangaroo / Rho** for $O(1)$ space). However, if $p$ is huge (even 2048 bits!) yet $p - 1 = \prod q_k^{e_k}$ factors into **small primes** $q_k$, **Pohlig–Hellman** projects $g$ and $h$ into each tiny prime-order subgroup, calls `bsgs(..., order=q_k)` in milliseconds, and stitches the full exponent $x \bmod (p - 1)$ back together using the Chinese Remainder Theorem.

## Choosing Safe Diffie–Hellman Parameters

To defeat BSGS, Pollard's Rho, Pohlig–Hellman, and Number Field Sieve attacks simultaneously:
- Use standardized **RFC 7919** safe primes ($p = 2q + 1$, where $q$ is also prime) of at least **2048 bits** (`ffdhe2048` or `ffdhe3072`), or migrate to **X25519 / P-256 ECDH** where the prime-order group has at least $2^{252}$ elements ($\sqrt{q} \approx 2^{126}$ security).
- Validate incoming public keys ($1 < h < p - 1$ and $h^q \equiv 1 \pmod p$ for subgroup DH) so peers cannot force your secret key into a small-order subgroup.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Suihi](/assets/images/narnia/sui.gif)
