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
readingTime: 7
---

Building SageMath from source on a rolling Linux distribution or macOS workstation rarely finishes before the challenge you needed it for is already over. Between `FLINT`, `PARI/GP`, `fplll`, `NTL`, and Cython ABI shifts across Python minor releases, native package managers routinely break mid-update. Pinning the official `sagemath/sagemath` container image eliminates those library mismatches and gives you a disposable algebraic workbench—complete with memory caps and network isolation—for Coppersmith root-finding, LLL/BKZ lattice reduction, and elliptic curve auditing.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Pinning the Algebraic Stack in Docker

In computational number theory, solver behavior depends directly on the underlying C/C++ libraries: `fplll` drives `LLL()` and `BKZ()`, `FLINT` handles polynomial arithmetic over `Zmod(N)`, and `PARI/GP` computes curve orders via Schoof-Elkies-Atkin (`SEA`). Pinning `sagemath/sagemath:10.4` locks those engines across teammates and CI runners while containing untrusted challenge scripts inside a resource-bounded sandbox.

```bash
# Run a solver script with strict memory, CPU, PID, and network isolation
docker run --rm -it \
  --memory=4g --cpus=2 --pids-limit=128 --network=none \
  -v "$PWD:/work" -w /work \
  sagemath/sagemath:10.4 \
  sage solve_coppersmith.sage

# Verify bundled engines and run a quick modular inverse check via sage -python
docker run --rm sagemath/sagemath:10.4 sage -python -c \
  "import sage.version, fpylll; from sage.all import Zmod; print(sage.version.version, Zmod(17)(3)**-1)"
```

Adding `--network=none` and `--memory=4g` prevents two common field disasters: malicious challenge attachments phoning home during import, and a misconfigured `BKZ` block size or `factor()` call exhausting host swap. When a script needs `pycryptodome` or `pwntools` alongside Sage, layer a two-line `Dockerfile` on top of `sagemath/sagemath:10.4` instead of modifying host site-packages:

```dockerfile
FROM sagemath/sagemath:10.4
RUN sage -pip install --no-cache-dir pycryptodome pwntools
```

---

## How `small_roots()` Turns Modular Congruences into Integer Roots

Low-exponent RSA ($e = 3$) and partial plaintext or key leakage break when an unknown value $x_0$ satisfies $f(x_0) \equiv 0 \pmod{N}$ with $|x_0| < X < N^{1/e - \epsilon}$. Sage's `small_roots()` implements Howgrave-Graham's reformulation of Coppersmith's theorem: rather than solving the modular equation directly, it builds a lattice of shift polynomials that all vanish at $x_0$ modulo $N^m$, reduces the basis with LLL, and extracts a short-norm polynomial $g(x)$ whose evaluations satisfy $|g(x_0)| < N^m$. Because $g(x_0)$ is both divisible by $N^m$ and strictly smaller than $N^m$ in absolute value, $g(x_0) = 0$ holds over $\mathbb{Z}$ with no modular wrap-around.

```text
  f(x) = 0 (mod N), |x0| < X
        │
        ▼  Generate shift polynomials: x^j * N^(m-i) * f(x)^i
  Coefficient Matrix (scaled by X^k)
        │
        ▼  LLL() -> short vector satisfying ||g(xX)||_2 < N^m / sqrt(d)
  Integer Polynomial g(x) = 0 over ZZ
        │
        ▼  Exact integer root search -> recover x0
```

Three subtle details explain almost every silent `[]` return in practice:

1. **Monic normalization can itself factor $N$:** `small_roots()` requires a monic polynomial over `Zmod(N)`. Calling `f = f.monic()` divides every term by the leading coefficient $\text{lc}(f) \bmod N$. If that raises `ZeroDivisionError`, you just stumbled onto $\gcd(\text{lc}(f), N) > 1$, which factors $N$ without running lattice reduction at all.
2. **Loose bounds blow up lattice dimension:** Lattice dimension grows roughly as $O(1 / (d \epsilon))$, where $d = \deg(f)$. Leaving `X` larger than the true byte-length bound forces smaller $\epsilon$ and drives LLL from milliseconds into minutes.
3. **Factoring with partial prime bits (`beta`) and multivariate limits:** When searching for a root modulo an unknown factor $p \ge N^\beta$ (such as RSA primes with known MSBs, where $\beta = 0.5$), pass `beta=0.5` so the bound tightens to $X < N^{\beta^2 / d - \epsilon}$. Also remember that Sage's built-in `small_roots()` is strictly univariate; multi-variable leakages require constructing the shift matrix manually and extracting common roots via Gröbner bases or resultants.

```python
from sage.all import Zmod, PolynomialRing, random_prime

# Lab: 1024-bit RSA modulus with known 400-bit prefix and 128-bit unknown suffix
p = random_prime(2**512 - 1, lbound=2**511)
q = random_prime(2**512 - 1, lbound=2**511)
N, e = p * q, 3
prefix = int.from_bytes(b"HEADER_V1:" + b"\x00" * 40, "big")
secret = 0x4142434445464748494a4b4c4d4e4f50
c = pow(prefix + secret, e, N)

R = PolynomialRing(Zmod(N), names=("x",))
(x,) = R.gens()
f = ((prefix + x) ** e - c).monic()
roots = f.small_roots(X=2**160, beta=1.0, epsilon=0.04)
print("Recovered:", [hex(int(r)) for r in roots])
# Output: Recovered: ['0x4142434445464748494a4b4c4d4e4f50']
```

---

## Kannan's Embedding and Column Balancing in `LLL()` and `BKZ()`

Linear congruential generators, biased ECDSA nonces, and hidden-number problems all reduce to an inhomogeneous modular relation such as $k p + e \equiv y \pmod{M}$ with small unknowns $|e|, |p| \ll M$. To solve this with `LLL()`, you convert the system into a homogeneous Shortest Vector Problem (SVP) via **Kannan's embedding**: append the constant term $y$ alongside a sentinel weight $B$ so the target secret vector $(e, p, B)$ sits inside the integer lattice $\Lambda \subset \mathbb{Z}^n$.

Because `LLL()` minimizes unweighted Euclidean norm $\sqrt{\sum v_i^2}$ in polynomial time—guaranteeing a first basis vector within $2^{(n-1)/4} \det(\Lambda)^{1/n}$—**column balancing** is non-negotiable. If $e$ and $p$ live near $2^{32}$ while the sentinel column is `1`, a vector with tiny $e$ and huge sentinel coordinate is penalized inconsistently against vectors that zero out the constant. Multiplying the sentinel column by $B \approx \max(|e|, |p|)$ puts every target coordinate on the same scale so $(e, p, B)$ stays cleanly below the Gaussian heuristic $\sqrt{n / (2\pi e)} \det(\Lambda)^{1/n}$.

```python
from sage.all import ZZ, matrix

# Lab: Recover small noise e (< 2^24) and multiplier p (< 2^32) from y = k*p + e mod M
M = 2**128 + 51
k = 0x9e3779b97f4a7c15f39cc0605cedc834
y = (k * 0x1337beef + 0x424242) % M
B = 2**32

# Target linear combination: p*[-k, 1, 0] + 1*[y, 0, B] + q*[M, 0, 0] = [e, p, B]
L = matrix(ZZ, [[M, 0, 0], [-k, 1, 0], [y, 0, B]])
for row in L.LLL(delta=0.99):
    if abs(row[2]) == B:
        s = 1 if row[2] == B else -1
        e_cand, p_cand = s * row[0], s * row[1]
        assert (k * p_cand + e_cand) % M == y
        print(f"Found p={hex(p_cand)}, e={hex(e_cand)}")
# Output: Found p=0x1337beef, e=0x424242
```

Notice two practical safeguards in that loop: checking `abs(row[2]) == B` handles the $\pm v$ sign ambiguity of lattice bases, and asserting the original modular congruence catches false short vectors when the bound $B$ is too tight. When lattice dimension grows past $n > 40$ (for example, 40+ biased ECDSA signatures), `LLL(delta=0.99)` often stalls above the target norm; switch to `L.BKZ(block_size=20)`—escalating `block_size` toward `30` if needed—for stronger blockwise Korkin-Zolotarev reduction.

---

## Curve Parameter Auditing with `EllipticCurve()`

Custom Weierstrass curves `EllipticCurve(GF(p), [a, b])` are quick to triage in Sage because point counting and pairing checks expose structural weaknesses in seconds:

- **Smooth group order (Pohlig-Hellman):** If `#E(GF(p))` factors into small prime powers $\prod q_i^{e_i}$, `discrete_log(Q, P, operation='+')` solves ECDLP inside each subgroup separately via Baby-Step Giant-Step or Pollard's rho and recombines them with the Chinese Remainder Theorem.
- **Anomalous curves (`#E == p`):** When `E.trace_of_frobenius() == 1` (since $\#E(\mathbb{F}_p) = p + 1 - t$), Smart's attack lifts $P$ and $Q$ into the $p$-adic curve $E(\mathbb{Q}_p)$ where the formal group logarithm turns scalar multiplication into simple division modulo $p$.
- **Invalid-curve and small-embedding-degree traps:** Server implementations that skip the on-curve check $y^2 \equiv x^3 + ax + b \pmod{p}$ compute scalar multiplication using only $a$ and the client-supplied $(x, y)$, silently operating on a forged curve $E': y^2 = x^3 + ax + b'$ whose order can be chosen to be smooth. Separately, if the embedding degree $k$ (smallest integer with $p^k \equiv 1 \pmod{r}$) is small, Weil or Tate pairings map ECDLP into the multiplicative group $\mathbb{F}_{p^k}^\times$.

```python
from sage.all import GF, EllipticCurve, discrete_log

E = EllipticCurve(GF(104729), [2, 3])
print("Order:", E.order(), "Trace:", E.trace_of_frobenius(), "Factors:", E.order().factor())
P = E.gens()[0]
Q = 71823 * P
print("Matches:", discrete_log(Q, P, ord=P.order(), operation="+") == 71823)
# Output: Order: 104832 Trace: -102 Factors: 2^7 * 3^2 * 7 * 13 | Matches: True
```

---

## Production Hardening and Cryptographic Audit Checks

Every algebraic shortcut above maps directly to an engineering invariant you should enforce and verify in production code:

- **Ban textbook RSA and unpadded algebra:** Always pair RSA encryption with RSA-OAEP (`SHA-256`) and signatures with RSA-PSS so plaintext structure cannot yield a small-root polynomial.
- **Eliminate ECDSA nonce bias and timing leaks:** Generate nonces deterministically with RFC 6979 (or hedged CSPRNG + key hashing) and enforce constant-time scalar multiplication; leaking even 4 MSBs across a few dozen signatures feeds directly into Kannan's embedding.
- **Standardize curves and validate incoming points:** Prefer Curve25519 / Ed25519 or NIST P-256 / P-384 over ad-hoc Weierstrass parameters, and verify incoming public keys against infinity, field bounds, curve equation, and prime-order subgroup membership.
- **Automate static checks in CI:** Scan repositories before release for raw modular arithmetic or unsafe curve primitives:

```bash
# Flag raw RSA PKCS#1 v1.5 / textbook exponentiation and custom EC parameters
rg -n "PKCS1v15|pow\(.+,\s*(3|65537)\s*,|EllipticCurve|EC_GROUP_new_curve_GFp" src/
openssl ecparam -name prime256v1 -check -noout
```

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
