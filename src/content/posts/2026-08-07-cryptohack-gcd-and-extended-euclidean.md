---
title: "CryptoHack — GCD & Extended Euclidean Algorithm"
description: "CryptoHack Mathematics walkthrough: computing Greatest Common Divisors and Bezout coefficients (u, v) via the Extended Euclidean Algorithm."
pubDate: "2025-10-04"
slug: "cryptohack-gcd-and-extended-euclidean"
category: "Crypto"
series: "cryptohack"
seriesOrder: 4
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "modular-arithmetic", "automation"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 5
---

# CryptoHack — GCD & Extended Euclidean Algorithm

Halloo **SuiiKawaii** dessu!! Stepping into CryptoHack's **Mathematics** track means leaving byte-level XOR puzzles behind and building the number-theoretic engine behind RSA, Diffie–Hellman, and elliptic curves. Today we unpack the **Euclidean Algorithm** and its **Extended** sibling for computing Bézout coefficients and modular inverses.

![Suisei](/assets/images/formulaone/suipad.gif)

## Problem Statement

CryptoHack splits this warm-up into two foundational challenges:

1. Compute the greatest common divisor $\gcd(66528, 52920)$.
2. Given primes $p = 26513$ and $q = 32321$, find integers $u$ and $v$ satisfying $p \cdot u + q \cdot v = \gcd(p, q)$, and report the smaller of the two coefficients.

While Python's standard library provides `math.gcd` and `pow(a, -1, m)`, implementing the Extended Euclidean Algorithm by hand ensures you understand exactly why modular inverses exist—and how common-modulus RSA attacks exploit them.

## Division Algorithm & Why Remainders Preserve GCD

The Euclidean algorithm rests on one deceptively simple invariant: for any integers $a, b$ with $b > 0$, writing $a = k \cdot b + r$ (where $r = a \bmod b$) satisfies:

$$\gcd(a, b) = \gcd(b, a \bmod b)$$

Why does this hold? Any integer $d$ dividing both $a$ and $b$ must also divide $r = a - k \cdot b$. Conversely, any integer dividing both $b$ and $r$ must divide $a = k \cdot b + r$. Because the set of common divisors never changes while $b$ shrinks strictly on every step, the process is guaranteed to terminate when the remainder hits zero, at which point $\gcd(a, 0) = a$.

Let us trace $\gcd(66528, 52920)$ explicitly in Python to watch the remainders collapse in just four divisions:

```python
def gcd_trace(a: int, b: int) -> int:
    while b != 0:
        q, r = divmod(a, b)
        print(f"{a:5d} = {q} * {b:5d} + {r}")
        a, b = b, r
    return a

print("Final GCD:", gcd_trace(66528, 52920))
```

```text
66528 = 1 * 52920 + 13608
52920 = 3 * 13608 + 12096
13608 = 1 * 12096 + 1512
12096 = 8 *  1512 + 0
Final GCD: 1512
```

Notice the logarithmic speed: even for 2048-bit RSA integers, the remainder shrinks by at least half every two iterations, finishing in a few thousand operations instead of $O(\sqrt{n})$ trial factoring.

## Computing Bézout Coefficients Step by Step

**Bézout's Identity** states that for any non-zero integers $a$ and $b$, there always exist integers $u$ and $v$ such that:

$$a \cdot u + b \cdot v = \gcd(a, b)$$

The **Extended Euclidean Algorithm (EGCD)** tracks $u$ and $v$ forward alongside the remainders instead of back-substituting after reaching zero. Using an iterative loop avoids Python's recursion depth limit when handling huge cryptographic moduli:

```python
def egcd(a: int, b: int) -> tuple[int, int, int]:
    """Return (g, u, v) such that a*u + b*v == g == gcd(a, b)."""
    old_r, r = a, b
    old_u, u = 1, 0
    old_v, v = 0, 1

    while r != 0:
        quotient = old_r // r
        old_r, r = r, old_r - quotient * r
        old_u, u = u, old_u - quotient * u
        old_v, v = v, old_v - quotient * v

    return old_r, old_u, old_v

p, q = 26513, 32321
g, u, v = egcd(p, q)
assert p * u + q * v == g
print(f"gcd = {g}, u = {u}, v = {v}")
print(f"Check: {p}*{u} + {q}*({v}) = {p*u + q*v}")
print("Answer (min coefficient):", min(u, v))
```

Running this iterative solver outputs the exact Bézout pair in microseconds:

```text
gcd = 1, u = 10245, v = -8404
Check: 26513*10245 + 32321*(-8404) = 1
Answer (min coefficient): -8404
```

## From Extended GCD to Modular Inverses

Why do cryptographers obsess over $p \cdot u + q \cdot v = 1$? Reduce both sides modulo $q$:

$$p \cdot u + q \cdot v \equiv p \cdot u \equiv 1 \pmod q$$

Whenever $\gcd(a, m) = 1$, the Bézout coefficient $u \bmod m$ **is** the modular multiplicative inverse $a^{-1} \bmod m$. This exact calculation computes the RSA private exponent $d \equiv e^{-1} \pmod{\varphi(N)}$. It also powers **RSA Common-Modulus Attacks**: if the same plaintext $m$ is encrypted under one modulus $N$ using two coprime public exponents $e_1, e_2$, finding $u, v$ such that $e_1 u + e_2 v = 1$ lets an attacker recover $m$ without factoring $N$ via $c_1^u \cdot c_2^v \equiv m^{e_1 u + e_2 v} \equiv m \pmod N$.

```python
def modinv(a: int, m: int) -> int:
    g, u, _ = egcd(a % m, m)
    if g != 1:
        raise ValueError(f"No inverse: gcd({a}, {m}) = {g}")
    return u % m

# Example RSA-style key inversion check:
# e = 65537, phi = (61 - 1) * (53 - 1) = 3120 -> d = 2753, (e * d) % phi == 1
e, phi = 65537, (61 - 1) * (53 - 1)
d = modinv(e, phi)
assert (e * d) % phi == 1
print(f"d = {d}, verification (e*d mod phi) = {(e * d) % phi}")
```

## Pitfalls & Verification Habits

- **Watch signs and negative remainders**: in Python, `a % m` always returns a result in `[0, m - 1]`, which keeps `modinv` clean, whereas in C/C++ `%` can preserve negative signs.
- **Guard against `gcd != 1`**: never silently return `u % m` when `g != 1`; in RSA key generation, `gcd(e, phi) != 1` means encryption is not bijective and decryption fails.
- **Always assert the identity**: keeping `assert a * u + b * v == g` in your solver catches swapped arguments or off-by-one sign errors immediately before submitting or feeding values into downstream attacks.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Wah](/assets/ringo.gif)
