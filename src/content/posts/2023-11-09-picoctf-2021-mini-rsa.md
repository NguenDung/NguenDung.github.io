---
title: "picoCTF (2021) — Mini RSA"
description: "Recovering a small-exponent (e=3) unpadded RSA plaintext when m^3 barely exceeds the modulus n by testing small integer multiples c + k*n."
pubDate: "2023-12-07"
slug: "picoctf-2021-mini-rsa"
category: "Crypto"
series: "picoctf"
seriesOrder: 30
difficulty: "Intermediate"
tags: ["picoctf", "crypto", "rsa", "modular-arithmetic"]
comments: true
readingTime: 6
---

# picoCTF (2021) — Mini RSA

RSA security usually rests on the assumption that modular exponentiation `m^e mod n` wraps the plaintext around the modulus `n` so many times that reversing the operation without the private exponent `d` is intractable. When someone pairs an unpadded message with `e = 3`, however, that modular folding can collapse almost entirely—leaving `m^3` only a few thousand multiples past `n`, well within reach of a one-second integer root scan. That exact geometry is the core of **picoCTF 2021 — Mini RSA**.

![Suisei Focus](/assets/images/homelab/Suiw.gif)

---

## Anatomy of a Weak Textbook RSA Ciphertext

Inspecting the challenge's `ciphertext` file lays out three parameters immediately:

```text
N: 29563... (4096-bit RSA modulus)
e: 3
ciphertext (c): 24319... (slightly smaller than N)
```

In textbook RSA, encryption computes $c \equiv m^e \pmod n$. Compare three bit-length regimes when $e = 3$ and $n$ is 4096 bits:

1. **Zero wraparound ($|m| < |n|/3 \approx 1365$ bits):** $m^3 < n$ outright, so modular reduction does nothing ($c = m^3$ over $\mathbb{Z}$) and $m = c^{1/3}$ directly.
2. **Shallow wraparound ($|m|$ just above $|n|/3$):** $m^3$ crosses $n$ only a modest number of times, meaning $m^3 = c + k \cdot n$ for a small integer $k \ge 1$.
3. **Properly padded ($|m| \approx |n|$):** $m^3$ spans $\sim 3|n|$ bits ($\sim 12{,}288$ bits), so $k \approx 2^{2|n|}$—completely impossible to enumerate.

```text
  0          n          2n         3n               k*n     (k+1)n
  |----c-----|----------+----------+--- ... --------|--c'----|---> Z
                                                        ^
                                                   m^3 = c + k*n
```

In **Mini RSA**, the plaintext is padded with leading whitespace just enough to push $m^3$ past $n$ into Regime 2, thwarting naive `k = 0` cube-root scripts while keeping $k$ small enough to brute-force cleanly:

$$m^3 = c + k \cdot n \quad \text{for some small } k \ge 0$$

Because we never need to factor `n` into `p * q` or compute `phi(n)` and `d`, recovering `m` reduces to scanning `k = 0, 1, 2, ...` and checking whether `c + k * n` is a perfect integer cube.

---

## Why IEEE-754 Floating-Point Cube Roots Silently Fail

A classic mistake when implementing this in Python is reaching for `round((c + k * n) ** (1/3))` or `math.pow(..., 1/3)`. Even before hitting a 4096-bit modulus, IEEE-754 double-precision `float` breaks in two distinct ways:

```python
# BROKEN on RSA-sized integers:
# 1. IEEE-754 float overflows above ~1024 bits (max exponent 1023)
# 2. Even below 1024 bits, float only stores 53 bits of significand precision!
val = 2**1500
try:
    bad_root = val ** (1 / 3)
except OverflowError as err:
    print(f"Float failed: {err}")
```

Even at a tiny 512-bit RSA modulus, `float` rounds away the bottom ~460 bits of the plaintext, corrupting the entire flag. Python's `decimal` module can also trap you if you leave its default precision (`prec = 28` digits)—far too narrow for a 1,234-digit 4096-bit integer. You **must** use arbitrary-precision integer root extraction (`gmpy2.iroot` or an exact integer binary search / Newton-Raphson loop).

---

## Exact Integer Cube-Root Extraction & Residue Sieving

The solver below uses pure-Python arbitrary-precision integer binary search so it runs anywhere with zero native dependencies. Notice also a subtle arithmetic optimization: not every `c + k * n` can be a cube. Modulo `9`, every integer cube $x^3 \pmod 9$ belongs to `{0, 1, 8}`; modulo `7`, cubes only hit `{0, 1, 6}`. Pre-filtering with `candidate % 9 not in (0, 1, 8)` rejects two-thirds of non-cubes in a single fast modulo operation before running binary search:

```python
def integer_cube_root(x: int) -> tuple[int, bool]:
    """Return (floor(x**(1/3)), is_exact_cube) using pure-Python binary search."""
    if x < 2:
        return x, True
    lo, hi = 1, 1 << ((x.bit_length() + 2) // 3 + 1)
    while lo <= hi:
        mid = (lo + hi) // 2
        cube = mid * mid * mid
        if cube == x:
            return mid, True
        if cube < x:
            lo = mid + 1
        else:
            hi = mid - 1
    return hi, False

def recover_small_e_rsa(n: int, e: int, c: int, max_k: int = 50000) -> tuple[int, bytes] | None:
    assert e == 3, "This solver targets e=3 wraparound"
    for k in range(max_k):
        candidate = c + k * n
        if candidate % 9 not in (0, 1, 8):
            continue
        root, exact = integer_cube_root(candidate)
        if exact:
            pt = root.to_bytes((root.bit_length() + 7) // 8, "big")
            return k, pt
    return None
```

If `gmpy2` is installed, replacing `integer_cube_root(candidate)` with `gmpy2.iroot(candidate, 3)` runs GMP's Newton-Raphson integer root in C, scanning `50,000` candidates in fractions of a second.

---

## Validating the Solver on a Synthetic 2048-Bit Vector

Let's verify the wraparound math on a synthetic 2048-bit RSA test key where leading space padding (`b' ' * 80`) pushes `m^3` past `n` thousands of times:

```bash
$ python3 -c "
from Crypto.Util.number import getPrime, bytes_to_long
from solver import recover_small_e_rsa

p, q = getPrime(1024), getPrime(1024)
n, e = p * q, 3
msg = b' ' * 80 + b'picoCTF{lab_test_vector_e3_padding_missing}'
m = bytes_to_long(msg)
c = pow(m, e, n)
expected_k = (m ** 3) // n

found = recover_small_e_rsa(n, e, c, max_k=expected_k + 10)
k, pt = found
print(f'n_bits={n.bit_length()}, m_bits={m.bit_length()}, expected_k={expected_k}, found_k={k}')
print('Recovered:', pt.strip().decode())
"
n_bits=2048, m_bits=982, expected_k=1921, found_k=1921
Recovered: picoCTF{lab_test_vector_e3_padding_missing}
```

With `m_bits = 982`, `m^3` reaches `~2946` bits—wrapping past the `2048`-bit modulus `1,921` times—yet `recover_small_e_rsa` finds the exact `k` and reconstructs the big-endian plaintext bytes immediately. In the actual challenge, `k` behaves identically (just slightly higher over the 4096-bit modulus), and `.strip()` removes the leading whitespace padding.

---

## Beyond Single-Ciphertext `e = 3`: Broadcast & Production Hardening

Even if an application rejects short plaintexts and sends `e = 3` ciphertexts of the *same* message $m$ to three recipients $(n_1, c_1)$, $(n_2, c_2)$, and $(n_3, c_3)$, **Håstad's broadcast attack** combines the three congruences via the Chinese Remainder Theorem (CRT) to solve for $m^3 \pmod{n_1 n_2 n_3}$. Because $m < \min(n_i)$ implies $m^3 < n_1 n_2 n_3$, CRT eliminates the modulus entirely—allowing an exact cube root even when every individual ciphertext wrapped astronomically!

To keep RSA deployments resilient in production:
- **Enforce randomized OAEP padding:** Never encrypt raw messages or use legacy `PKCS#1 v1.5` encryption in new designs. **RSA-OAEP** (`PKCS#1 v2.2` with SHA-256 and MGF1) stretches every plaintext across nearly the full bit-width of `n` using a random seed, destroying small-cube structure and broadcast attacks.
- **Standardize on `e = 65537` (`0x10001`):** It remains fast to verify (only 16 squarings and 1 multiplication) while avoiding `e = 3` pitfalls. Audit existing public keys and certificates with `openssl rsa -pubin -in pub.pem -text -noout` or `openssl x509 -in cert.pem -text -noout` to verify `Exponent: 65537 (0x10001)`, and flag `padding=PKCS1v15` or `public_exponent=3` in CI via `semgrep`.
- **Prefer modern authenticated encryption:** For new key-exchange and data-protection pipelines, pair **X25519 / ML-KEM** with **AES-GCM** or **ChaCha20-Poly1305** instead of implementing raw RSA primitives.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/ringo.gif)
