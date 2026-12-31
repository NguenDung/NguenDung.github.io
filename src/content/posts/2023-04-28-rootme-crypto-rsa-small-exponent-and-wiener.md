---
title: "Root-Me — Cryptanalysis: Small Public/Private Exponent RSA Pitfalls"
description: "Why textbook RSA requires OAEP padding and standard 65537 exponents — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-05-12"
slug: "rootme-crypto-rsa-small-exponent-and-wiener"
category: "Crypto"
series: "rootme"
seriesOrder: 14
difficulty: "Intermediate"
tags: ["rootme", "crypto", "rsa", "modular-arithmetic"]
officialUrl: "https://www.root-me.org/"
featured: false
comments: true
readingTime: 5
---

Konmachi!! **SuiiKawaii** here! ✨ RSA feels unbreakable when you look at a 2048-bit modulus $N = p \cdot q$, yet choosing a tiny exponent to "optimize performance" collapses the entire cryptosystem in milliseconds. In Root-Me's intermediate RSA challenges, two classic mistakes appear repeatedly: a tiny public exponent $e$ with unpadded plaintext, and a tiny private exponent $d$ vulnerable to Wiener's continued-fraction attack. Let's analyze the math behind both and verify them cleanly in Python.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## 1. Challenge Context: When Exponents Break RSA

Textbook RSA encrypts a message integer $m < N$ via $c \equiv m^e \pmod N$ and decrypts using $d \equiv e^{-1} \pmod{\varphi(N)}$ via $m \equiv c^d \pmod N$. Security relies on modular reduction hiding the structure of $m^e$ and keeping $d$ too large for Diophantine approximation. Shrinking either $e$ or $d$ without randomized padding (OAEP) lets number-theoretic attacks recover $m$ or factor $N$ immediately.

---

## 2. Diagnostic Triage on `(N, e, c)`

Before writing a solver, inspect the sizes of $e$, $N$, and $c$ relative to one another:

```python
# Quick parameter triage for textbook RSA challenges
n_bits = n.bit_length()
e_bits = e.bit_length()
print(f"N bits: {n_bits}, e: {e if e_bits < 32 else f'<{e_bits}-bit int>'}")

if e <= 17 and c < n:
    print("[!] Candidate for small public exponent integer e-th root attack")
elif e_bits >= n_bits - 8:
    print("[!] Huge public exponent e -> suspect small private exponent d (Wiener's attack)")
```

Two completely opposite exponent shapes point us to two distinct attacks:
1. **Tiny $e$ (e.g., $e = 3$):** If $m^e < N$, then $c = m^e \pmod N = m^e$ over the integers $\mathbb{Z}$—no wrap-around ever occurred!
2. **Huge $e \approx N$:** Because $e \cdot d \equiv 1 \pmod{\varphi(N)}$, choosing a small private exponent $d$ forces $e$ to be nearly the same bit-length as $N$.

---

## 3. Small Public Exponent ($e = 3$) & Exact Integer Roots

When $e = 3$ and a short flag $m$ satisfies $m^3 < N$, taking the ordinary cube root recovers $m$ immediately. Even when $m^3$ wraps around $N$ a small number of times ($c + kN = m^3$ for $k = 0, 1, 2, \dots$), we can test small multiples of $N$ in microseconds.

Never use floating-point math (`c ** (1/3)`) on multi-hundred-digit RSA integers—IEEE 754 doubles only have 53 bits of significand precision and will corrupt the lower bits of $m$. Use exact integer binary search instead:

```python
def integer_nth_root(val: int, n: int) -> tuple[int, bool]:
    """Return (floor(val ** (1/n)), is_exact) using exact binary search."""
    if val < 2:
        return val, True
    lo, hi = 1, 1 << ((val.bit_length() + n - 1) // n + 1)
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if pow(mid, n) <= val:
            lo = mid
        else:
            hi = mid - 1
    return lo, pow(lo, n) == val


def solve_small_e(n: int, e: int, c: int, max_k: int = 100_000) -> bytes | None:
    for k in range(max_k):
        root, exact = integer_nth_root(c + k * n, e)
        if exact:
            return root.to_bytes((root.bit_length() + 7) // 8, "big")
    return None
```

If the same unpadded message $m$ is encrypted under $e = 3$ to three *different* moduli $N_1, N_2, N_3$ (Håstad's Broadcast Attack), applying the Chinese Remainder Theorem combines $(c_1, c_2, c_3)$ into $C \equiv m^3 \pmod{N_1 N_2 N_3}$, restoring the $m^3 < N_1 N_2 N_3$ condition for an exact cube root.

---

## 4. Small Private Exponent ($d < \frac{1}{3} N^{1/4}$): Wiener's Attack

From the RSA key equation $ed - k\varphi(N) = 1$, dividing both sides by $d \cdot \varphi(N)$ gives:
$$\left| \frac{e}{\varphi(N)} - \frac{k}{d} \right| = \frac{1}{d \cdot \varphi(N)}$$
Since $\varphi(N) = N - (p + q - 1)$ is very close to $N$, Michael Wiener proved that whenever $d < \frac{1}{3} N^{1/4}$, the approximation $\left| \frac{e}{N} - \frac{k}{d} \right| < \frac{1}{2d^2}$ holds. By Legendre's theorem on Diophantine approximation, $\frac{k}{d}$ **must** appear as one of the convergents of the continued fraction expansion of $\frac{e}{N}$!

Each candidate convergent $\frac{k}{d}$ gives a candidate $\varphi(N) = \frac{ed - 1}{k}$. Since $p + q = N - \varphi(N) + 1$ and $p \cdot q = N$, we simply check whether the quadratic equation $x^2 - (p+q)x + N = 0$ has integer roots:

```python
import math
from typing import Iterator


def continued_fraction(num: int, den: int) -> Iterator[int]:
    while den:
        q, r = divmod(num, den)
        yield q
        num, den = den, r


def convergents(cf: Iterator[int]) -> Iterator[tuple[int, int]]:
    n0, n1 = 0, 1
    d0, d1 = 1, 0
    for a in cf:
        n2 = a * n1 + n0
        d2 = a * d1 + d0
        yield n2, d2
        n0, n1 = n1, n2
        d0, d1 = d1, d2


def wieners_attack(n: int, e: int) -> tuple[int, int, int] | None:
    for k, d in convergents(continued_fraction(e, n)):
        if k == 0 or (e * d - 1) % k != 0:
            continue
        phi = (e * d - 1) // k
        s = n - phi + 1  # candidate p + q
        disc = s * s - 4 * n
        if disc >= 0:
            root = math.isqrt(disc)
            if root * root == disc and (s + root) % 2 == 0:
                p = (s + root) // 2
                q = (s - root) // 2
                if p * q == n:
                    return p, q, d
    return None
```

Running `wieners_attack(n, e)` against a 2048-bit key with a 256-bit `d` recovers `(p, q, d)` in under 2 milliseconds—requiring zero external libraries.

---

## 5. Production Hardening: Standard Exponents & OAEP

In real software, never implement raw modular exponentiation directly or tune $d$ for decryption speed:

```python
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, rsa

private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
public_key = private_key.public_key()

ciphertext = public_key.encrypt(
    b"session-key-material",
    padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None),
)
plaintext = private_key.decrypt(
    ciphertext,
    padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None),
)
```

- **Use `e = 65537` ($2^{16} + 1$):** Large enough to prevent small-$e$ paddingless wrapping, yet sparse in binary (`0x10001`) for fast encryption.
- **Mandate OAEP / PSS:** Randomized padding blocks deterministic and algebraic attacks.
- **Prefer X25519 + AEAD** for new key-exchange designs over RSA key transport.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
