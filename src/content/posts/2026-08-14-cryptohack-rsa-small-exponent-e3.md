---
title: "CryptoHack — RSA Small Public Exponent (e = 3 Root)"
description: "CryptoHack RSA pitfall walkthrough: why unpadded RSA with e = 3 breaks via a direct integer cube root when m^3 < N."
pubDate: "2026-02-10"
slug: "cryptohack-rsa-small-exponent-e3"
category: "Crypto"
series: "cryptohack"
seriesOrder: 7
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "rsa", "modular-arithmetic"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 4
---

# CryptoHack — RSA Small Public Exponent (e = 3 Root)

Halloo **SuiiKawaii** dessu!! One of the fastest sanity checks in any RSA CTF challenge is inspecting the public exponent $e$. When an implementation picks $e = 3$ for speed and encrypts a short message without randomized padding, the modulus $N$ can stop protecting the message altogether!

![Suisei](/assets/images/picoctf/suisei-1.gif)

## Challenge Setup & The Wraparound Condition

Textbook RSA encrypts an integer plaintext $m \in [0, N - 1]$ via:

$$c = m^e \bmod N$$

To make decryption impossible without factoring $N = p \cdot q$, the exponentiation **must** wrap around the modulus $N$ many times so that modular reduction scrambles the high-order bits. Now consider a standard 2048-bit modulus ($N \approx 2^{2048}$) paired with $e = 3$, encrypting a short ASCII flag of 50 bytes ($m < 2^{400}$):

$$m^3 < (2^{400})^3 = 2^{1200} \ll N$$

Because $m^3$ is strictly smaller than $N$, the $\bmod N$ reduction performs **zero reduction**! The ciphertext $c$ is literally the exact integer cube $m^3$ over $\mathbb{Z}$, meaning you do not need $p$, $q$, $\varphi(N)$, or $d$—computing $\sqrt[3]{c}$ over the integers recovers $m$ immediately.

## Why Floating-Point Cube Roots Silently Fail

A common mistake when writing a quick solver in Python is calling `c ** (1/3)` or `math.pow(c, 1/3)`. Python `float` uses IEEE-754 double precision, which only stores **53 bits of significand** (roughly 15–17 decimal digits). Any integer larger than $2^{53}$ gets rounded silently, corrupting the bottom hundreds of bits of your flag:

```python
flag = b"crypto{n3v3r_us3_fl04ts_f0r_rsa_1nt3g3rs}"
m = int.from_bytes(flag, "big")
c = m ** 3  # Simulating m^3 < N (no modular wraparound)

wrong_m = int(round(c ** (1 / 3)))
print("Original bit length:", m.bit_length())
print("Float root bytes:   ", wrong_m.to_bytes((wrong_m.bit_length() + 7) // 8, "big"))
```

```text
Original bit length: 327
Float root bytes:    b'cryptn\x1c\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00'
```

Only the leading few characters survive before IEEE-754 rounding destroys the rest! Always stay inside arbitrary-precision integer arithmetic (`int` in Python or `gmpy2.iroot`).

## Exact Integer Root Extraction

Computing an exact integer $k$-th root in pure Python takes only a 10-line binary search over `[0, 1 << ((c.bit_length() + k - 1) // k)]`. Notice that we also explicitly verify `lo ** k == c` so the helper fails loudly if $m^k$ actually wrapped past $N$:

```python
def exact_iroot(c: int, k: int) -> int:
    if c < 0:
        raise ValueError("c must be non-negative")
    if c == 0:
        return 0
    lo = 0
    hi = 1 << ((c.bit_length() + k - 1) // k + 1)
    while lo < hi:
        mid = (lo + hi) // 2
        if mid ** k < c:
            lo = mid + 1
        else:
            hi = mid
    if lo ** k != c:
        raise ValueError("Value is not an exact k-th power (did m^e wrap mod N?)")
    return lo

# Lab demonstration with a 2048-bit-scale modulus simulation
sample_flag = b"crypto{e_equals_3_without_padding_is_broken}"
c = int.from_bytes(sample_flag, "big") ** 3

recovered_m = exact_iroot(c, 3)
print("Exact integer cube root:", recovered_m.to_bytes((recovered_m.bit_length() + 7) // 8, "big").decode())
```

```text
Exact integer cube root: crypto{e_equals_3_without_padding_is_broken}
```

## Beyond Exact Roots: Small-Overflow & Hastad Variants

What if $m^3$ barely exceeded $N$—say $m^3 = c + k \cdot N$ for a small integer $k \in [0, 10^5]$? You can still break it without factoring $N$ simply by looping `k` over small non-negative integers and testing whether $c + k \cdot N$ is a perfect cube! Even if $m$ is padded linearly (such as a fixed prefix plus a short secret) or broadcast to three different moduli with $e = 3$, **Coppersmith's short-pad attack** and **Håstad's Broadcast Attack** (via CRT + `exact_iroot`) still recover $m$ efficiently.

```python
def small_overflow_cube_root(c: int, n: int, max_k: int = 10000) -> int:
    for k in range(max_k):
        candidate = c + k * n
        try:
            return exact_iroot(candidate, 3)
        except ValueError:
            continue
    raise ValueError("No exact cube found within max_k wraparounds")
```

## Hardening RSA Implementations

Never deploy "textbook" RSA ($m^e \bmod N$) in production, regardless of whether $e = 3$ or $e = 65537$:

- **Always use randomized padding**: Wrap plaintexts with **RSA-OAEP** (e.g., `PKCS1_OAEP` with SHA-256) for encryption and **RSA-PSS** for signatures. Proper OAEP expands every message with random salt to fill almost the entire bit length of $N$, guaranteeing $m > N^{1/e}$ and defeating deterministic guessing, small-$e$ root extraction, and broadcast attacks.
- **Prefer `e = 65537` (`0x10001`)**: Using $e = 65537$ prevents small-exponent root and Håstad attacks out of the box while keeping public-key verification fast (only 17 modular multiplications/squarings).
- **Prefer modern curves for new designs**: When building new protocols, **X25519 + ChaCha20-Poly1305** or **Ed25519** eliminates RSA padding-oracle and exponent pitfalls altogether.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Wah](/assets/wah.gif)
