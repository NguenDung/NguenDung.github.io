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
readingTime: 5
---

# CTF Field Lab — RSA Weakness & Parameter Audit Checklist

Halloo **SuiiKawaii** dessu!! Whenever a crypto CTF drops an RSA public key or an `(N, e, c)` tuple on your desk, launching straight into heavy general factoring is almost always the wrong first move. Auditing the relationships between `N`, `e`, and `c` first lets you spot textbook parameter bugs in seconds.

![Suisei](/assets/images/picoctf/suisei-8.gif)

## Initial Key & Parameter Inspection

Before writing an attack script, inspect the raw parameters. For PEM keys, `openssl` immediately exposes modulus bit length and public exponent:

```bash
$ openssl rsa -pubin -in pubkey.pem -text -noout
Public-Key: (2048 bit)
Modulus:
    00:c4:91:7e:2b:...
Exponent: 3 (0x3)
```

Walk a five-point triage checklist before touching heavy factoring tools:

1. **Modulus size (`N.bit_length()`):** Anything under ~300 bits factors locally in milliseconds (`ecm` / `factordb`), and 512-bit moduli are readily tractable.
2. **Sanity GCD:** Check `math.gcd(c, N) == 1`; any non-trivial divisor leaks `p` immediately.
3. **Exponent magnitude (`e`):** Tiny `e` (`3`, `5`) invites integer-root or broadcast attacks; huge `e` (`≈ N`) signals tiny private `d` (Wiener).
4. **Sibling moduli:** Multiple `(N_i, c_i)` values enable batch GCD or Håstad's Broadcast Attack.
5. **Prime structure:** Close primes fall to Fermat, while smooth `p - 1` falls to Pollard's `p - 1`.

## Low Public Exponent & Broadcast Failure Modes

When `e = 3` and plaintext `m` lacks randomized padding (like OAEP), `m^e` may never wrap modulo `N`. If `m^e < N`, ciphertext `c` equals exact integer `m^e`, and taking an integer `e`-th root recovers `m` without factoring `N`.

Avoid `round(c ** (1 / 3))`: IEEE-754 floats lose precision above 53 bits and corrupt 256-bit flags. Use exact integer binary search (or `gmpy2.iroot`):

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

If `m^e` wraps a few times (`c + k*N = m^e`), testing small `k` values still works; if the same unpadded `m` is encrypted to `e` coprime moduli `N_1, ..., N_e`, Håstad's Broadcast Attack combines them via CRT into `m^e mod (N_1 ... N_e)` and applies the same root.

## Prime Generation Bugs: Shared, Close & Smooth Primes

When `e = 65537` and `N` is 2048 bits, check for defective prime generation:

- **Shared primes:** Weak PRNG seeding across two keys `N_1, N_2` lets `math.gcd(N_1, N_2)` factor both in `O(log N)`.
- **Close primes (Fermat):** When `|p - q|` is small (`< N^(1/4)`), `N = a^2 - b^2` resolves quickly starting at `a = isqrt(N) + 1`.
- **Smooth `p - 1` (Pollard's `p - 1`):** If `p - 1` factors into small primes `<= B`, `gcd(a^(B!) - 1, N)` reveals `p`.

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
        if j % 256 == 0 and 1 < (g := math.gcd(x - 1, n)) < n:
            return g, n // g
    return None
```

## Huge Public Exponent & Wiener's Attack

If `e` is nearly as large as `N`, the private exponent `d` may have been chosen small (`d < (1/3) * N^(1/4)`). Since `e*d - k*phi(N) = 1`, `k/d` sits among the continued-fraction convergents of `e/N`. Each candidate yields `phi(N) = (e*d - 1) // k`, verified in `O(1)` by solving `x^2 - (N - phi(N) + 1)x + N = 0`:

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

Running this audit on a 1024-bit challenge key with a 200-bit `d` finishes instantly:

```text
$ python3 rsa_audit.py --check wiener
[+] Convergent hit at step 142: k=849102... d=14829104... (200 bits)
[+] Verified p * q == N -> recovered flag: flag{w1en3r_l0ves_sm4ll_d}
```

## Production Cryptographic Hardening

- **Never deploy textbook RSA (`pow(m, e, N)`):** Always pair encryption with **RSA-OAEP (SHA-256)** and signatures with **RSA-PSS** to defeat small-`e`, broadcast, and algebraic malleability attacks.
- **Enforce standard key parameters:** Use 2048-bit+ (ideally 3072-bit) moduli from independent OS CSPRNG primes with `e = 65537`, never small `d`.
- **Prefer modern curves on new systems:** Use **X25519** and **Ed25519** for new protocols to eliminate RSA parameter-generation hazards altogether.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
