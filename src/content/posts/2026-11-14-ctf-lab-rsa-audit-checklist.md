---
title: "CTF Field Lab — RSA Weakness & Parameter Audit Checklist"
description: "Quick decision tree for auditing textbook RSA parameters (N, e, c) in CTF crypto challenges: small e, shared prime gcd, Fermat close primes, and Wiener."
pubDate: "2026-07-17"
slug: "ctf-lab-rsa-audit-checklist"
category: "Crypto"
series: "ctf-labs"
seriesOrder: 7
difficulty: "Intermediate"
tags: ["ctf-labs", "crypto", "rsa", "modular-arithmetic"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 7
---

# CTF Field Lab — RSA Weakness & Parameter Audit Checklist

Pulling a 2048-bit RSA modulus out of an API token signer or challenge script and immediately firing up `yafu` or `msieve` almost always burns time for nothing. Most broken RSA deployments fail at parameter-generation or padding time, not modulus bit-length—meaning a quick structural check across `(N, e, c)` solves them in milliseconds.

![Suisei](/assets/images/picoctf/suisei-1.gif)

## Inspecting Key Material & Mapping the Audit Tree

Start by extracting raw ASN.1/DER fields from any PEM key or X.509 certificate rather than trusting wrapper text:

```bash
$ openssl rsa -pubin -in pubkey.pem -text -noout
Public-Key: (2048 bit)
Modulus:
    00:c4:91:7e:2b:...
Exponent: 3 (0x3)

# Extract exact Python integers (n, e) directly from PEM
$ python3 -c "
from cryptography.hazmat.primitives import serialization
k = serialization.load_pem_public_key(open('pubkey.pem', 'rb').read())
nums = k.public_numbers()
print('n_bits =', nums.n.bit_length(), 'e =', nums.e)
"
```

Run through this triage tree in order—each branch goes from $O(\log N)$ arithmetic up to lattice/factoring heuristics:

```text
  Inputs: (N, e, c) [+ sibling keys / ciphertexts]
    │
    ├─► gcd(c, N) > 1 ──────────────► Instant factor p = gcd(c, N)
    ├─► N.bit_length() <= 512 ──────► Local ECM / SIQS / FactorDB
    ├─► Multiple (N_i, c_i) ────────► Batch GCD(N_i, N_j) or Håstad CRT
    ├─► Same N, coprime (e_1, e_2) ─► Common Modulus Bezout (c1^u * c2^v mod N)
    ├─► Small e (3, 5) & unpadded ──► Exact integer e-th root / small k*N
    ├─► Close p, q or smooth p-1 ───► Fermat square search / Pollard p-1
    └─► Huge e (~ N) ───────────────► Wiener continued fractions (d < N^0.25 / 3)
```

One sanity check catches surprises early: `math.gcd(c, N) > 1` sounds rare, yet if an unpadded message happens to be a multiple of $p$, then $c \equiv m^e \equiv 0 \pmod p$, so $\gcd(c, N)$ drops $p$ right in your lap.

## Low Public Exponent, Broadcast & Common Modulus Traps

When $e = 3$ and plaintext $m$ is unpadded (no RSA-OAEP), $m^e$ frequently never wraps modulo $N$. A 40-byte secret is 320 bits wide; cubed, it reaches only 960 bits—less than half of a 2048-bit modulus. Consequently $c = m^3$ holds as an ordinary integer equality, letting an exact integer $e$-th root recover $m$ without touching $\phi(N)$.

Never write `round(c ** (1 / 3))` in Python. IEEE-754 doubles carry only 53 bits of significand precision, so anything wider than 7 bytes gets silently rounded into garbage. Binary search on arbitrary-precision integers (or `gmpy2.iroot`) stays exact at any bit width:

```python
def integer_nth_root(x: int, n: int) -> tuple[int, bool]:
    """Exact integer n-th root via binary search; avoids float precision loss."""
    if x < 2:
        return x, True
    lo, hi = 0, 1 << ((x.bit_length() + n - 1) // n)
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if mid ** n <= x:
            lo = mid
        else:
            hi = mid - 1
    return lo, (lo ** n == x)

m, exact = integer_nth_root(c, e)
if exact:
    print(m.to_bytes((m.bit_length() + 7) // 8, "big"))
```

Three adjacent low-exponent or multi-message traps appear constantly in audits:

- **Small wrap-around ($m^e = c + kN$):** If $m^e$ exceeds $N$ by a small factor, testing $k = 0, 1, 2, \dots$ until `integer_nth_root(c + k * N, e)` returns `exact=True` works cleanly for small $k$.
- **Håstad's Broadcast Attack:** If the same unpadded $m$ is encrypted under $e$ distinct coprime moduli $N_1, \dots, N_e$, the Chinese Remainder Theorem combines $c_i \equiv m^e \pmod{N_i}$ into a single $M \equiv m^e \pmod{\prod N_i}$. Since $m < \min(N_i)$, $m^e < \prod N_i$ holds unconditionally, and one $e$-th root over $\mathbb{Z}$ recovers $m$.
- **Common Modulus Reuse:** If a system reuses one modulus $N$ with two coprime exponents $\gcd(e_1, e_2) = 1$ on the same $m$, the Extended Euclidean Algorithm finds integers $u, v$ with $u e_1 + v e_2 = 1$. Computing $c_1^u \cdot c_2^v \equiv m \pmod N$ recovers $m$ directly (remembering to invert $c_i$ modulo $N$ via `pow(c_i, -1, N)` when its Bezout coefficient is negative).

## Defective Prime Generation: Shared, Close & Smooth Primes

When $e = 65537$ and $N$ is 2048 bits, shift focus to how $p$ and $q$ were sampled:

- **Shared primes across keys:** Entropy-starved boot environments (embedded devices, freshly cloned VMs) occasionally collide on one prime between two keys $N_1, N_2$. A single `math.gcd(N_1, N_2)` factors both in $O(\log N)$, and across thousands of public keys a remainder-tree **batch GCD** finds every colliding pair in $O(k \log^2 k)$.
- **Fermat's close-prime factorization:** Writing $N = p q = \left(\frac{p+q}{2}\right)^2 - \left(\frac{p-q}{2}\right)^2 = a^2 - b^2$, notice that $a - \lceil\sqrt{N}\rceil \approx \frac{(p-q)^2}{8\sqrt{N}}$. Whenever $|p - q| \lesssim N^{1/4}$, stepping $a$ upward from `isqrt(N) + 1` hits a perfect square $b^2 = a^2 - N$ almost immediately.
- **Pollard's $p - 1$ on smooth primes:** By Fermat's Little Theorem, $a^{p-1} \equiv 1 \pmod p$. If every prime power dividing $p - 1$ is bounded by $B$, then $B!$ is a multiple of $p - 1$, making $\gcd(a^{B!} - 1, N) = p$. Watch out for one subtle failure mode: if *both* $p - 1$ and $q - 1$ are smooth inside the same batch interval, `gcd(x - 1, N)` jumps straight to `N` instead of `p`. Check `gcd` more frequently or roll back to a smaller step if you hit `N`.

```python
import math

def audit_factor_weaknesses(n: int, siblings: list[int] | None = None) -> tuple[int, int] | None:
    for m in siblings or []:
        if m != n and 1 < (g := math.gcd(n, m)) < n:
            return g, n // g

    a = math.isqrt(n) + 1
    for _ in range(200_000):
        b2 = a * a - n
        b = math.isqrt(b2)
        if b * b == b2:
            return a - b, a + b
        a += 1

    x = 2
    for j in range(2, 50_000):
        x = pow(x, j, n)
        if j % 256 == 0:
            g = math.gcd(x - 1, n)
            if 1 < g < n:
                return g, n // g
    return None
```

## Huge Public Exponents & Wiener's Continued Fractions

When $e$ has roughly the same bit length as $N$, developers often picked a tiny private key $d$ to speed up server-side decryption or signing. From $ed - k\phi(N) = 1$ and $\phi(N) = N - (p+q) + 1 \approx N$, dividing through by $dN$ yields:

$$\left|\frac{e}{N} - \frac{k}{d}\right| < \frac{1}{2d^2} \quad \text{whenever } d < \frac{1}{3}N^{1/4}$$

By Legendre's theorem on Diophantine approximation, $k/d$ is guaranteed to appear among the continued-fraction convergents of $e/N$. Each convergent $(k, d)$ proposes $\phi(N) = (ed - 1) / k$, which we verify in $O(1)$ by checking whether $x^2 - (N - \phi(N) + 1)x + N = 0$ has integer roots $p, q$:

```python
import math

def wiener_attack(n: int, e: int) -> tuple[int, int, int] | None:
    """Recover (d, p, q) when d < (1/3) * N^(1/4) via convergents of e/n."""
    num, den, n0, n1, d0, d1 = e, n, 0, 1, 1, 0
    while den:
        q, num, den = num // den, den, num % den
        k, d = q * n1 + n0, q * d1 + d0
        n0, n1, d0, d1 = n1, k, d1, d
        if k > 0 and (e * d - 1) % k == 0:
            phi = (e * d - 1) // k
            s = n - phi + 1
            disc = s * s - 4 * n
            if disc >= 0 and (r := math.isqrt(disc)) * r == disc and (s + r) % 2 == 0:
                p, q_val = (s + r) // 2, (s - r) // 2
                if p * q_val == n:
                    return d, p, q_val
    return None
```

On a 1024-bit challenge modulus with a 200-bit private exponent, iterating the convergents finishes before Python's startup overhead is even noticeable:

```text
$ python3 rsa_audit.py --check wiener
[+] Convergent hit at step 142: k=849102... d=14829104... (200 bits)
[+] Verified p * q == N -> recovered flag: flag{w1en3r_l0ves_sm4ll_d}
```

If Wiener comes back empty while $e$ is still huge, Boneh-Durfee lattice reduction extends the recoverable bound up to $d < N^{0.292}$. Also watch out for keys generated with $\gcd(e, \phi(N)) > 1$: encryption still runs forward, yet decryption is non-unique and requires extracting modular $e$-th roots modulo $p$ and $q$ before recombining with CRT.

## Production Cryptographic Hardening

- **Ban textbook RSA (`pow(m, e, N)`):** Always pair encryption with **RSA-OAEP (SHA-256)** and signatures with **RSA-PSS**; randomized padding defeats low-$e$, broadcast, and algebraic malleability attacks in one stroke, and eliminates PKCS#1 v1.5 padding-oracle footguns.
- **Lock down key generation:** Require at least 2048-bit (preferably 3072-bit) moduli sourced from an OS CSPRNG (`getrandom`), fix `e = 65537`, never share moduli across keypairs, and avoid custom small-$d$ optimizations.
- **Prefer elliptic curves on new systems:** Standardize on **X25519** for key agreement and **Ed25519** for signatures—compact keys, constant-time primitives, and none of RSA's parameter-generation pitfalls.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/ringo.gif)
