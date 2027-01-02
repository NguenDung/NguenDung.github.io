---
title: "CryptoHack — Elliptic Curve Point Addition & Montgomery Ladder Timing Safety"
description: "Implementing constant-time scalar multiplication to resist power/timing leaks — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-12-15"
slug: "cryptohack-ecc-point-addition-and-double-and-add"
category: "Crypto"
series: "cryptohack"
seriesOrder: 24
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "ecc", "modular-arithmetic"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In the early CryptoHack ECC challenges, implementing point addition on a short Weierstrass curve feels purely algebraic, right up until you notice how easily scalar multiplication leaks secret bits through execution branches. Let's walk through both the group law and why a constant-time Montgomery ladder belongs in every production ECC implementation.

![Suisei Intro](/assets/images/maze/suipad.gif)

---

## Short Weierstrass Arithmetic & The Edge Cases

Over a prime field $\mathbb{F}_p$ ($p > 3$), a short Weierstrass curve is defined by $E: y^2 \equiv x^3 + ax + b \pmod{p}$ with discriminant $4a^3 + 27b^2 \not\equiv 0 \pmod{p}$. Before writing any scalar multiplication routine, point addition $P + Q$ has four distinct cases you must handle cleanly:

1. **Identity element ($\mathcal{O}$):** $\mathcal{O} + Q = Q$ and $P + \mathcal{O} = P$.
2. **Inverse points ($P = -Q$):** If $x_1 = x_2$ and $y_1 \equiv -y_2 \pmod{p}$ (including $y_1 = 0$ on a 2-torsion point), the chord is vertical and $P + Q = \mathcal{O}$.
3. **Point doubling ($P = Q$):** Use the tangent slope $\lambda = (3x_1^2 + a)(2y_1)^{-1} \bmod p$.
4. **Distinct points ($x_1 \neq x_2$):** Use the secant slope $\lambda = (y_2 - y_1)(x_2 - x_1)^{-1} \bmod p$.

```python
INF = None  # Projective or sentinel representation for point at infinity

def point_add(P, Q, a: int, p: int):
    if P is INF:
        return Q
    if Q is INF:
        return P
    x1, y1 = P
    x2, y2 = Q
    if x1 == x2 and (y1 + y2) % p == 0:
        return INF
    if P == Q:
        lam = ((3 * x1 * x1 + a) * pow(2 * y1, -1, p)) % p
    else:
        lam = ((y2 - y1) * pow(x2 - x1, -1, p)) % p
    x3 = (lam * lam - x1 - x2) % p
    y3 = (lam * (x1 - x3) - y1) % p
    return (x3, y3)
```

---

## Why Naive Double-and-Add Leaks Scalar Bits

With `point_add` ready, the textbook way to compute $Q = kP$ is binary double-and-add: iterate over the bits of scalar $k$, always double `R`, and conditionally add `P` only when bit $k_i = 1$. That conditional branch is the classic timing and Simple Power Analysis (SPA) vulnerability.

Even if modular inversion is fast, an extra `point_add` takes measurable CPU cycles, leaves a distinct instruction-cache footprint, and produces a noticeably wider power spike on embedded hardware. An observer who measures execution duration per bit—or even total runtime across repeated queries—can recover both the Hamming weight and individual bit positions of the private scalar $k$.

```python
def naive_scalar_mul(k: int, P, a: int, p: int):
    R = INF
    adds = 0
    for bit in bin(k)[2:]:
        R = point_add(R, R, a, p)
        if bit == "1":          # Data-dependent branch leaks k_i!
            R = point_add(R, P, a, p)
            adds += 1
    return R, adds
```

Running two 256-bit scalars with different Hamming weights illustrates the leak immediately:

```text
k_sparse = 0x80000000...0001 -> 256 doublings,   2 additions
k_dense  = 0xffffffff...ffff -> 256 doublings, 256 additions
```

---

## Constant-Time Montgomery Ladder Implementation

The Montgomery ladder eliminates data-dependent control flow by maintaining two points $(R_0, R_1)$ whose invariant is $R_1 - R_0 = P$. For every bit of $k$ from MSB to LSB, we perform **exactly one addition and one doubling**, regardless of whether the bit is `0` or `1`:

- If $k_i = 0$: $R_1 \leftarrow R_0 + R_1$, $R_0 \leftarrow 2R_0$.
- If $k_i = 1$: $R_0 \leftarrow R_0 + R_1$, $R_1 \leftarrow 2R_1$.

Notice that the two cases are symmetric: if we conditionally swap $(R_0, R_1)$ in constant time before and after the step (or index without secret-dependent memory addresses), the instruction sequence never branches on $k_i$.

```python
def cswap(cond: int, A, B, p: int):
    # Constant-time arithmetic swap on affine coords (avoid INF in inner loop)
    mask = -cond  # 0 or -1
    ax, ay = A
    bx, by = B
    dx = (ax ^ bx) & mask
    dy = (ay ^ by) & mask
    return (ax ^ dx, ay ^ dy), (bx ^ dx, by ^ dy)

def montgomery_ladder(k: int, P, a: int, p: int, nbits: int = 256):
    # Fixed-bit-length loop avoids leaking bit_length(k); assumes 1 <= k < order(P)
    R0 = INF
    R1 = P
    for i in range(nbits - 1, -1, -1):
        bit = (k >> i) & 1
        if R0 is not INF and R1 is not INF:
            R0, R1 = cswap(bit, R0, R1, p)
            R1 = point_add(R0, R1, a, p)
            R0 = point_add(R0, R0, a, p)
            R0, R1 = cswap(bit, R0, R1, p)
        else:
            # Handle leading zeros before first set bit uniformly in production via projective coords
            R0, R1 = (R0, R1) if bit == 0 else (R1, R0)
            R1 = point_add(R0, R1, a, p)
            R0 = point_add(R0, R0, a, p)
            R0, R1 = (R0, R1) if bit == 0 else (R1, R0)
    return R0
```

> [!TIP]
> In real cryptographic libraries, even `R0 is INF` branching is removed by working in **complete projective formulas** (such as Renes–Costello–Batina complete addition for prime-order Weierstrass curves or X-only Montgomery coordinates on Curve25519) and using constant-time Montgomery multiplication (`F_p` without `pow(..., -1, p)` inside the loop).

---

## Defensive Engineering Takeaways

- **Remove secret-dependent branches:** Never branch on scalar bits (`if bit == "1"`) or secret-dependent coordinates (`if R0 is INF`) inside scalar multiplication.
- **Fix loop bounds:** Iterate over the full curve bit-length (e.g. `256` iterations) instead of `k.bit_length()`, otherwise leading zero bits leak scalar magnitude.
- **Prefer complete or X-only formulas:** Use vetted libraries (`cryptography`, `libsodium`, `boringssl`) that implement constant-time field arithmetic, projective coordinates, and scalar blinding rather than rolling custom Weierstrass loops in Python.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
