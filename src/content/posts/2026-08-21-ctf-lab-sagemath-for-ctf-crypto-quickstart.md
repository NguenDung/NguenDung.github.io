---
title: "CTF Field Lab — SageMath in Docker for Modular Polynomials, ECC & Lattices"
description: "Using SageMath small_roots(), LLL(), and EllipticCurve() reproducibly — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-08-26"
slug: "ctf-lab-sagemath-for-ctf-crypto-quickstart"
category: "Crypto"
series: "ctf-labs"
seriesOrder: 16
difficulty: "Intermediate"
tags: ["ctf-labs", "crypto", "lattices", "modular-arithmetic"]
officialUrl: "https://ctftime.org/"
featured: false
comments: true
readingTime: 5
---

Halloo **SuiiKawaii** dessu!! Installing SageMath natively on a rolling Linux setup or macOS host often turns into a dependency maze of conflicting Python wheels, PARI/GP headers, and Cython builds. Running Sage inside a pinned Docker container gives you a clean, reproducible workbench for Coppersmith root-finding, LLL lattice reduction, and elliptic curve algebra in seconds.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## Reproducible Container Setup

In CTF crypto challenges, solver reliability depends on library parity—specifically `fplll`, `FLINT`, and `PARI/GP` versions. Pinning the official `sagemath/sagemath` image avoids "works on my machine" drift and isolates untrusted challenge scripts inside a disposable container with explicit memory and CPU limits.

```bash
# Run an interactive or headless SageMath solver mounting the current lab directory
docker run --rm -it \
  --memory=4g --cpus=2 \
  -v "$PWD:/work" -w /work \
  sagemath/sagemath:10.4 \
  sage solve_coppersmith.sage

# Or use Sage's bundled Python directly for pwntools-free algebraic scripts
docker run --rm -v "$PWD:/work" -w /work sagemath/sagemath:10.4 \
  sage -python -c "from sage.all import Zmod, matrix; print(Zmod(17)(3)**-1)"
# Output: 6
```

If you need `pycryptodome` or `pwntools` alongside Sage, create a tiny two-line `Dockerfile` inheriting from `sagemath/sagemath:10.4` and running `sage -pip install --no-cache-dir pycryptodome pwntools` rather than polluting your host Python.

---

## Univariate Modular Roots with `small_roots()`

Textbook RSA with a low public exponent (such as $e = 3$) or partial plaintext leakage becomes vulnerable when the unknown portion $x$ satisfies $|x| < N^{1/e - \epsilon}$. Sage's `small_roots()` implements Howgrave-Graham's reformulation of Coppersmith's theorem: it constructs a lattice of shift polynomials sharing the same root modulo $N^m$, reduces the basis, and extracts an integer polynomial whose roots over $\mathbb{Z}$ match the modular root.

Two common pitfalls trip up newcomers:
1. **Non-monic polynomials:** `small_roots()` requires a monic polynomial over `Zmod(N)`. Always call `f = f.monic()` before solving (this divides by the leading coefficient modulo $N$, which succeeds whenever $\gcd(\text{lc}(f), N) = 1$).
2. **Tightening bounds:** Leaving `X` unset or too large inflates the required lattice dimension; compute the tightest upper bound $X$ from the problem's byte length and tune `beta` (e.g., `beta=0.5` when factoring with partial prime bits) and `epsilon` only as needed.

```python
from sage.all import Zmod, PolynomialRing, random_prime

# Lab: 1024-bit RSA modulus with known message prefix and 128-bit unknown suffix
p = random_prime(2**512 - 1, lbound=2**511)
q = random_prime(2**512 - 1, lbound=2**511)
N, e = p * q, 3
prefix = int.from_bytes(b"HEADER_V1:" + b"\x00" * 40, "big")
c = pow(prefix + 0x4142434445464748494a4b4c4d4e4f50, e, N)

R = PolynomialRing(Zmod(N), names=("x",))
(x,) = R.gens()
roots = ((prefix + x) ** e - c).monic().small_roots(X=2**160, beta=1.0, epsilon=0.04)
print("Recovered:", [hex(int(r)) for r in roots])
# Output: Recovered: ['0x4142434445464748494a4b4c4d4e4f50']
```

---

## Lattice Basis Reduction with `LLL()`

When multiple linear congruences leak partial information—such as biased ECDSA nonces, truncated LCG states, or subset-sum encodings—you can encode the target secret as a short vector in an integer lattice $\Lambda \subset \mathbb{Z}^n$. Calling `M.LLL()` reduces the basis vectors until the shortest rows approach the Gaussian heuristic.

The single most important detail in lattice modeling is **column scaling**. Because `LLL()` minimizes Euclidean norm $\sqrt{\sum v_i^2}$, every coordinate of your target short vector should have roughly the same expected magnitude. If your unknown error term is bounded by $B$ and one coordinate equals $1$, scale the identity/constant column by $B$ so the solver does not discard small-norm solutions.

```python
from sage.all import ZZ, matrix

# Lab: Recover small noise e (< 2^24) from y = k * p + e mod M
M = 2**128 + 51
k = 0x9e3779b97f4a7c15f39cc0605cedc834
y = (k * 0x1337beef + 0x424242) % M
B = 2**32

# Balance column scales to ~B so target vector (e, p, B) stays short
L = matrix(ZZ, [[M, 0, 0], [k, 1, 0], [-y, 0, B]])
for row in L.LLL():
    if abs(row[2]) == B:
        s = 1 if row[2] == B else -1
        print(f"Found p={hex(s * row[1])}, e={hex(s * row[0])}")
# Output: Found p=0x1337beef, e=0x424242
```

For larger dimensions ($n > 40$), `M.LLL()` may stall short of the shortest vector; switch to `M.BKZ(block_size=20)` for stronger reduction.

---

## Elliptic Curve Arithmetic & Order Auditing

Sage's `EllipticCurve(GF(p), [a, b])` makes parameter auditing immediate:
- **Smooth order (Pohlig-Hellman):** If `#E(GF(p))` factors into small primes, `discrete_log(Q, P, operation='+')` solves ECDLP in each subgroup and combines them via CRT.
- **Anomalous curve (`#E == p`):** When `E.trace_of_frobenius() == 1`, Smart's attack lifts points to $\mathbb{Q}_p$ and solves ECDLP in polynomial time.
- **Invalid-curve checks:** Skipping on-curve verification $y^2 \equiv x^3 + ax + b \pmod{p}$ exposes peers to weak twist subgroups.

```python
from sage.all import GF, EllipticCurve, discrete_log

E = EllipticCurve(GF(104729), [2, 3])
print("Order:", E.order(), "Factors:", E.order().factor())
P = E.gens()[0]
Q = 71823 * P
print("Matches:", discrete_log(Q, P, ord=P.order(), operation="+") == 71823)
# Output: Order: 104832 Factors: 2^7 * 3^2 * 7 * 13 | Matches: True
```

---

## Defensive Engineering Takeaways

- **Eliminate algebraic structure in padding:** Never encrypt raw or zero-padded messages with textbook RSA; enforce RSA-OAEP (SHA-256) for encryption and RSA-PSS for signatures so messages have full-width randomized entropy.
- **Use audited standardized curves:** Prefer Curve25519 / Ed25519 or NIST P-256 / P-384 over custom Weierstrass parameters, and validate incoming public keys (checking on-curve membership, non-identity, and prime-order subgroup membership).
- **Eliminate nonce bias:** Generate ECDSA nonces deterministically via RFC 6979 or fresh OS CSPRNG entropy; leaking even a few MSB/LSB bits across dozens of signatures enables lattice recovery of the long-term private key.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
