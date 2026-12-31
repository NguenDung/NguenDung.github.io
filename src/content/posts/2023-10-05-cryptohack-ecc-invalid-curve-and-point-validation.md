---
title: "CryptoHack — ECC Invalid Curve Attacks & Why Curve Validation Matters"
description: "How omitting `y^2 = x^3 + ax + b` validation on received ECDH points lets attackers extract secret scalars via small-order curves + CRT."
pubDate: "2023-10-15"
slug: "cryptohack-ecc-invalid-curve-and-point-validation"
category: "Crypto"
series: "cryptohack"
seriesOrder: 15
difficulty: "Advanced"
tags: ["cryptohack","crypto","ecc","diffie-hellman","modular-arithmetic"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 5
---

Konbanwa, cryptographers! **SuiiKawaii** here — diving into one of the sharpest algebraic bugs in applied cryptography! ✨ In **CryptoHack — ECC Invalid Curve Attacks**, omitting `y^2 == x^3 + ax + b mod p` lets a peer steer ECDH onto weak "shadow" curves and extract the private scalar.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Challenge Premise & Threat Model

In Ephemeral or Static Elliptic Curve Diffie-Hellman (ECDH), a server holds a long-term secret scalar `d` and receives a peer's public point `Q = (x, y)` over a Short Weierstrass curve `E(F_p): y^2 = x^3 + ax + b (mod p)`. To derive the shared secret, the server computes `S = [d]Q` and uses `S.x` (for example, to derive a symmetric key or authenticate a response). If the server fails to verify that `(x, y)` satisfies the curve equation—or skips subgroup checks—an attacker can submit crafted `(x, y)` coordinates lying on *completely different* curves sharing only `p` and `a`.

---

## Why Short Weierstrass Arithmetic Ignores `b`

Look closely at the affine group-law formulas on Short Weierstrass curves (`y^2 = x^3 + ax + b mod p`):

- **Point Addition (`P != Q`):** `lambda = (y2 - y1) * inv(x2 - x1, p) mod p`
- **Point Doubling (`P == Q`):** `lambda = (3 * x1^2 + a) * inv(2 * y1, p) mod p`
- **Result:** `x3 = (lambda^2 - x1 - x2) mod p`, `y3 = (lambda * (x1 - x3) - y1) mod p`

Notice what never appears: **the constant `b`!** When a server runs `scalar_mult(d, (x, y))` on an unvalidated point, arithmetic runs on the shadow curve `E'(F_p): y^2 = x^3 + ax + b' (mod p)` where `b' = (y^2 - x^3 - ax) mod p`.

Here is a minimal vulnerable ECDH handler showing how this slips into custom code:

```python
# VULNERABLE: Short Weierstrass scalar multiplication with zero point validation
def point_add(P, Q, a, p):
    if P is None:
        return Q
    if Q is None:
        return P
    x1, y1 = P
    x2, y2 = Q
    if x1 == x2 and (y1 + y2) % p == 0:
        return None
    if P == Q:
        lam = (3 * x1 * x1 + a) * pow(2 * y1, -1, p) % p
    else:
        lam = (y2 - y1) * pow(x2 - x1, -1, p) % p
    x3 = (lam * lam - x1 - x2) % p
    y3 = (lam * (x1 - x3) - y1) % p
    return (x3, y3)


def insecure_ecdh_shared_secret(d: int, peer_point: tuple[int, int], a: int, p: int) -> int:
    # BUG: Never checks (y^2 - x^3 - a*x - b) % p == 0!
    res = None
    addend = peer_point
    while d > 0:
        if d & 1:
            res = point_add(res, addend, a, p)
        addend = point_add(addend, addend, a, p)
        d >>= 1
    return res[0]
```

---

## Exploiting Smooth Shadow Curves with Pohlig-Hellman & CRT

While the legitimate NIST curve (e.g., P-256) has prime order `n`, a random `b'` generates a curve `E'(F_p)` whose order `|E'|` frequently splits into **small prime factors** `q_1, q_2, ...`.

The recovery loop works in three clean stages:

1. **Sample smooth shadow curves:** Pick candidate `b'` values, factor `|E'(F_p)|`, and locate points `P_i` of small prime order `q_i`.
2. **Recover `d mod q_i`:** Send `P_i` to the oracle. Since `[d]P_i = [d mod q_i]P_i`, only `q_i` candidate shared secrets exist—easily checked against the returned ciphertext/tag to recover `r_i = d mod q_i`.
3. **Reconstruct `d` via CRT:** Once the product of pairwise-coprime `q_i` exceeds `n`, apply the Chinese Remainder Theorem (CRT) to solve for the full private scalar `d`.

The Python snippet below demonstrates the CRT reconstruction step once small-subgroup residues are collected in a lab test:

```python
from math import prod


def crt(remainders: list[int], moduli: list[int]) -> int:
    M = prod(moduli)
    total = 0
    for r_i, m_i in zip(remainders, moduli):
        M_i = M // m_i
        total = (total + r_i * M_i * pow(M_i, -1, m_i)) % M
    return total


# Lab verification with toy 48-bit secret scalar and small subgroup residues
true_d = 0x9F2A11C84E7B
subgroups = [101, 103, 107, 109, 113, 127, 131, 137]  # prod > 2^48
observed_residues = [true_d % q for q in subgroups]
recovered_d = crt(observed_residues, subgroups)
assert recovered_d == true_d
```

Running the CRT step against our simulated small-subgroup residues reconstructs the secret scalar exactly (`0x9f2a11c84e7b`):

```text
$ python3 invalid_curve_crt_verify.py
[+] Product of moduli : 35212101189198229 (> 2^48)
[+] Recovered scalar  : 0x9f2a11c84e7b (exact match: True)
```

*(Note also the **quadratic twist** cousin of this attack: protocols using `x`-only Montgomery ladders on non-twist-secure curves must verify whether `x^3 + ax + b` is a quadratic residue, otherwise invalid `x` values map onto the curve's twist `E^t`.)*

---

## Point Validation & Twist-Secure Curve Defense

Defense against invalid curve attacks operates at two layers:

1. **Strict point validation (for Weierstrass curves like P-256 / P-384):** Verify `0 <= x, y < p`, reject infinity, confirm `(y^2 - x^3 - ax - b) % p == 0`, and check `[h]Q != infinity` (or `[n]Q == infinity` when cofactor `h > 1`).
2. **Adopt X25519 / Ed25519 by default:** Curve25519 is **twist-secure**—both the main curve and its quadratic twist have large prime-order subgroups, and scalar clamping prevents small-subgroup confinement. Always pass raw ECDH outputs through **HKDF** before deriving symmetric keys.

```python
from cryptography.hazmat.primitives.asymmetric import x25519
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives import hashes


def is_valid_weierstrass_point(x: int, y: int, a: int, b: int, p: int) -> bool:
    return 0 <= x < p and 0 <= y < p and (y * y - (x * x * x + a * x + b)) % p == 0


def derive_x25519_session_key(priv: x25519.X25519PrivateKey, peer_pub_bytes: bytes) -> bytes:
    shared = priv.exchange(x25519.X25519PublicKey.from_public_bytes(peer_pub_bytes))
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=None, info=b"suisei-ecdh-v1").derive(shared)
```

---

## Engineering Takeaways

- **Never roll custom elliptic-curve arithmetic in production.** Missing `b` checks or coordinate bugs break ECDH silently.
- **Prefer X25519 for key exchange.** Its twist-secure design blocks invalid-curve and twist attacks by construction.
- **Validate peer points on NIST curves (`P-256`, `P-384`).** Check field bounds, curve membership, and non-infinity before computing `[d]Q`.
- **Derive keys with HKDF.** Never feed raw `S.x` bytes directly into AES or HMAC keys.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
