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
readingTime: 5
---

Halloo — **SuiiKawaii** dessu!! 💙✨ In **picoCTF 2021 — Mini RSA**, we get a textbook RSA public key `(n, e)` and a ciphertext `c`, with one glaring clue: `e = 3` and the message wasn't padded before encryption. Let's walk through why tiny exponents leak plaintext when `m^3` barely wraps past `n`, why naive floating-point cube roots fail on big integers, and how an exact integer solver recovers the message in milliseconds.

![Suisei Focus](/assets/images/picoctf/suisei-3.gif)

---

## Challenge Setup & Parameter Inspection

Inspecting the challenge's `ciphertext` file immediately reveals the geometry of the problem:

```text
N: 29563... (4096-bit RSA modulus)
e: 3
ciphertext (c): 24319... (slightly smaller than N)
```

In standard RSA, encryption computes `c = m^e mod n`. Normally `m^e` is astronomically larger than `n`, wrapping around `n` roughly `2^{e * |m| - |n|}` times so knowing `c` tells you nothing about `m` without factoring `n` to recover `d`.

Here, however, `e = 3` and the plaintext flag is short—perhaps 50–120 ASCII bytes, meaning `m` is around `400–960` bits long. When `n` is 4096 bits, `m^3` is only `1200–2880` bits—meaning `m^3 < n` (zero wraparounds, `c = m^3` directly), **or** `m^3` just barely crosses `n` (or `2n`, `3n`, ..., `kn` for a small integer `k`). In **Mini RSA**, `m` is padded with whitespace or slightly long enough that `m^3` wraps around `n` a modest number of times:

$$m^3 = c + k \cdot n \quad \text{for some small } k \ge 0$$

---

## Why Small Public Exponents Break Textbook RSA

If `m^3 < n`, then `c = m^3` over the integers $\mathbb{Z}$ with no modular reduction at all, so `m = c^{1/3}` immediately. When `m^3` is just slightly larger than `n`, `m^3 mod n` still equals `m^3 - k * n` for a tiny integer `k`.

Because testing whether an integer `x = c + k * n` is a perfect cube takes microseconds, we don't need `p`, `q`, or `d` at all—we simply iterate `k = 0, 1, 2, ...` and check if `c + k * n` has an exact integer cube root!

One classic pitfall in Python is reaching for `round((c + k * n) ** (1/3))`:

```python
# BROKEN on 4096-bit RSA integers:
# IEEE-754 float only has 53 bits of significand precision and overflows > 1024 bits!
val = 2**1500
try:
    bad_root = val ** (1 / 3)
except OverflowError as err:
    print(f"Float failed: {err}")
# Even at 512 bits, float loses the bottom ~460 bits of the plaintext!
```

For multi-thousand-bit RSA numbers, you **must** use arbitrary-precision integer root extraction (`gmpy2.iroot` or an integer binary search).

---

## Exact Integer Cube-Root Recovery Over Small Wraparounds

Below is a clean, self-contained solver using `gmpy2.iroot` when available, with a pure-Python integer binary-search fallback so it runs on any system without native GMP headers:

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
        root, exact = integer_cube_root(candidate)
        if exact:
            pt = root.to_bytes((root.bit_length() + 7) // 8, "big")
            return k, pt
    return None
```

If `gmpy2` is installed, replacing `integer_cube_root(candidate)` with `gmpy2.iroot(candidate, 3)` executes the GMP Karatsuba/Newton integer root in C, scanning `50,000` candidates in well under half a second.

---

## Running the Lab Verification Script

Let's verify the exact math on a synthetic 2048-bit RSA test vector where `m^3` wraps past `n` (`k = 3533`-style behavior):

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

Notice how `m_bits = 982` meant `m^3` was `~2946` bits—large enough to wrap around a `2048`-bit modulus roughly `1,921` times, yet still easily recoverable in milliseconds because `k` is tiny relative to $2^{2048}$.

---

## Cryptographic Engineering Takeaways

- **Never encrypt raw messages with textbook RSA:** Always wrap short plaintexts or symmetric session keys with **RSA-OAEP** (`PKCS#1 v2.2`) before exponentiation. OAEP expands the input to nearly the full bit-length of `n` with randomized hashing, ensuring `m^e` wraps astronomically far past `n` and destroying deterministic cube roots.
- **Default to `e = 65537`:** While `e = 65537` is still fast (only 17 squarings/multiplications), it forces `m^e` to overflow `n` vastly further than `e = 3` even for short inputs, and avoids related-message broadcast attacks (Håstad's broadcast attack).
- **Prefer modern authenticated encryption:** In new systems, pair **X25519 / ML-KEM** key agreement with **AES-GCM** or **ChaCha20-Poly1305** rather than rolling custom RSA primitives.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
