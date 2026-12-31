---
title: "CryptoHack — Elliptic Curves: Point Addition & Scalar Multiplication"
description: "Implementing finite-field elliptic curve point addition and double-and-add scalar multiplication over E(Fp): y^2 = x^3 + ax + b from scratch in Python."
pubDate: "2026-04-20"
slug: "cryptohack-elliptic-curves-point-addition"
category: "Crypto"
series: "cryptohack"
seriesOrder: 11
difficulty: "Advanced"
tags: ["cryptohack", "crypto", "modular-arithmetic", "automation", "rsa", "ecc", "ssh"]
officialUrl: "https://cryptohack.org/challenges/ecc/"
comments: true
readingTime: 5
---

Halloo — **SuiiKawaii** dessu!! ✨ Elliptic Curve Cryptography (**ECC**) secures TLS 1.3 key exchanges, SSH `ed25519` keys, and modern WebAuthn passkeys using 256-bit keys instead of bulky 3072-bit RSA moduli. Today we walk through CryptoHack's introductory ECC track by building finite-field **point addition** and **double-and-add scalar multiplication** from scratch in Python!

![Suisei Focus](/assets/images/picoctf/suisei-8.gif)

---

## The Group Law Over Prime Fields $\mathbb{F}_p$

In CryptoHack's starter ECC challenges, curves are written in **short Weierstrass form** over a prime finite field $\mathbb{F}_p$ ($\text{char}(\mathbb{F}_p) > 3$):

$$E(\mathbb{F}_p): \quad y^2 \equiv x^3 + ax + b \pmod{p}$$

Before arithmetic begins, the curve must be **non-singular** ($4a^3 + 27b^2 \not\equiv 0 \pmod{p}$) to prevent cusps or self-intersections. With a special identity element $\mathcal{O}$ (**point at infinity**), the points on $E(\mathbb{F}_p)$ form an abelian group:

1. **Identity:** $P + \mathcal{O} = \mathcal{O} + P = P$.
2. **Negation:** For $P = (x, y)$, its inverse is $-P = (x, -y \bmod p)$, giving $P + (-P) = \mathcal{O}$.
3. **Distinct Addition ($P \neq \pm Q$):** Draw the secant line through $P=(x_1,y_1)$ and $Q=(x_2,y_2)$, find the third curve intersection, and reflect across the $x$-axis:
   $$\lambda = (y_2 - y_1)(x_2 - x_1)^{-1} \bmod p$$
4. **Point Doubling ($P = Q, y_1 \neq 0$):** Take the tangent line at $P$ via implicit differentiation:
   $$\lambda = (3x_1^2 + a)(2y_1)^{-1} \bmod p$$

In both cases, the resulting point $R = (x_3, y_3)$ is:
$$x_3 = (\lambda^2 - x_1 - x_2) \bmod p, \qquad y_3 = (\lambda(x_1 - x_3) - y_1) \bmod p$$

---

## Implementing Point Arithmetic & Double-and-Add

In Python 3.8+, modular inversion is built right into `pow(val, -1, p)`—no external libraries required. Notice how we represent $\mathcal{O}$ as `None` and verify every operand actually lies on the curve before computing.

```python
O = None  # Point at infinity (group identity)

def is_on_curve(P, a: int, b: int, p: int) -> bool:
    if P is O:
        return True
    x, y = P
    return (y * y - (x * x * x + a * x + b)) % p == 0

def ec_neg(P, p: int):
    if P is O:
        return O
    return (P[0], (-P[1]) % p)

def ec_add(P, Q, a: int, p: int):
    if P is O:
        return Q
    if Q is O:
        return P
    x1, y1 = P
    x2, y2 = Q
    if x1 == x2 and (y1 + y2) % p == 0:
        return O
    if P == Q:
        lam = (3 * x1 * x1 + a) * pow(2 * y1, -1, p) % p
    else:
        lam = (y2 - y1) * pow(x2 - x1, -1, p) % p
    x3 = (lam * lam - x1 - x2) % p
    y3 = (lam * (x1 - x3) - y1) % p
    return (x3, y3)

def ec_mul(k: int, P, a: int, p: int):
    if k < 0:
        return ec_mul(-k, ec_neg(P, p), a, p)
    R, Q = O, P
    while k > 0:
        if k & 1:
            R = ec_add(R, Q, a, p)
        Q = ec_add(Q, Q, a, p)
        k >>= 1
    return R
```

Let's verify this implementation against CryptoHack's standard starter curve $E(\mathbb{F}_{9739}): y^2 \equiv x^3 + 497x + 1768 \pmod{9739}$:

```python
p, a, b = 9739, 497, 1768
assert (4 * pow(a, 3, p) + 27 * pow(b, 2, p)) % p != 0

P = (493, 5564)
Q = (1539, 4742)
R = (4403, 5202)
assert all(is_on_curve(pt, a, b, p) for pt in (P, Q, R))

# S = P + P + Q + R
S = ec_add(ec_add(ec_mul(2, P, a, p), Q, a, p), R, a, p)
assert is_on_curve(S, a, b, p)

# Verify group inverse and scalar multiplication [7863]X
X = (5323, 5438)
Q_mul = ec_mul(7863, X, a, p)
assert is_on_curve(Q_mul, a, b, p)
assert ec_add(P, ec_neg(P, p), a, p) is O

print(f"S = {S}")
print(f"[7863]X = {Q_mul}")
```

```text
S = (4215, 2162)
[7863]X = (7385, 5253)
```

Double-and-add computes $[k]P$ in $O(\log_2 k)$ steps, whereas recovering $k$ from $(P, [k]P)$ is the **Elliptic Curve Discrete Logarithm Problem (ECDLP)**—requiring $O(\sqrt{n})$ work via Pollard's rho on prime-order curves.

---

## Side Channels & Invalid Curve Attacks

Textbook double-and-add solves CryptoHack math cleanly, but **never use it on production private keys**:

1. **Timing & Power Leakage:** In `while k > 0`, `ec_add(R, Q, ...)` only runs when `k & 1 == 1`. Timing or power traces leak private scalar bits directly, so production code uses a constant-time **Montgomery ladder**.
2. **Invalid Curve Attacks:** Notice `ec_add` never uses `b`! If an ECDH server skips checking $y'^2 \equiv x'^3 + ax' + b \pmod p$ on peer point $Q'$, an attacker can send points from a weak curve with small subgroups, recover $d \bmod q_i$, and reconstruct $d$ via CRT.

```python
def montgomery_ladder(k: int, P, a: int, p: int):
    """Constant-step scalar multiplication skeleton (mitigates branch leakage)."""
    R0, R1 = O, P
    for bit in range(k.bit_length() - 1, -1, -1):
        if (k >> bit) & 1:
            R0 = ec_add(R0, R1, a, p)
            R1 = ec_add(R1, R1, a, p)
        else:
            R1 = ec_add(R0, R1, a, p)
            R0 = ec_add(R0, R0, a, p)
    return R0

def safe_ecdh_shared_secret(priv_d: int, peer_Q, a: int, b: int, p: int, order_n: int):
    """Rejects infinity, off-curve points, and out-of-range scalars before ECDH."""
    if peer_Q is O:
        raise ValueError("Peer point cannot be infinity")
    if not is_on_curve(peer_Q, a, b, p):
        raise ValueError("Invalid curve point: failed Weierstrass equation")
    if not (1 <= priv_d < order_n):
        raise ValueError("Private scalar out of subgroup range")
    shared = montgomery_ladder(priv_d, peer_Q, a, p)
    if shared is O:
        raise ValueError("Degenerate shared secret")
    return shared
```

### Key Takeaways
- Always check the curve equation $y^2 \equiv x^3 + ax + b \pmod p$ (and reject $\mathcal{O}$) on untrusted peer points before multiplying.
- Prefer modern curves designed for constant-time ladders and single-coordinate arithmetic—such as **Curve25519 (X25519)** and **Ed25519**—over legacy short Weierstrass curves when building new protocols.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
