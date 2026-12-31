---
title: "picoCTF 2025 — Even RSA Can Be Broken: Batch GCD & Entropy Auditing"
description: "Checking RSA prime independence using Euclid GCD and hardware entropy sources — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-06-17"
slug: "picoctf-2025-even-rsa-can-be-broken-shared-primes"
category: "Crypto"
series: "picoctf"
seriesOrder: 50
difficulty: "Intermediate"
tags: ["picoctf", "crypto", "rsa", "modular-arithmetic"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 5
---

Halloo, **SuiiKawaii** here! 👋✨ RSA feels mathematically invincible when both primes are 1024-bit random integers—until one of those primes isn't independent or isn't odd at all. In **picoCTF 2025 — Even RSA Can Be Broken**, we look at how weak prime generation collapses modulus factorization in milliseconds, and how defenders audit key corpora using Euclid's GCD and kernel entropy checks.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## Why Prime Independence Breaks RSA

RSA security rests on the difficulty of factoring $N = p \cdot q$ when $p$ and $q$ are large, distinct, randomly chosen odd primes. Two classic key-generation bugs shatter that assumption without ever needing a Number Field Sieve:

1. **Degenerate or even primes:** If a buggy prime generator emits $p = 2$ (the only even prime), then $N$ itself is even, $\gcd(N, 2) = 2$, and $q = N / 2$ immediately.
2. **Shared primes across keys:** If embedded devices or containers generate keys with low boot entropy or a deterministic PRNG, two distinct moduli $N_1 = p \cdot q_1$ and $N_2 = p \cdot q_2$ accidentally share the factor $p$. Computing $\gcd(N_1, N_2)$ reveals $p$ in microseconds—the exact technique behind the famous Heninger et al. ("Mining Your Ps and Qs") TLS/SSH audit.

---

## Inspecting the Public Key & Modulus Parity

Always start by inspecting the provided public key or service parameters directly instead of guessing bit sizes or exponents. If you have a PEM key or raw `(N, e, c)` output, verify `N mod 2`, bit length, and public exponent first:

```bash
# Inspect an RSA public key in PEM format and check modulus parity
openssl rsa -pubin -in pubkey.pem -text -noout

# Quick parity & bit-length check on a hex or decimal modulus
python3 -c '
n = int(open("modulus.txt").read().strip(), 0)
print(f"bit_length={n.bit_length()}  even={n % 2 == 0}  lsb={n & 1}")
'
```

If `even=True` (trailing hex digit in `{0,2,4,6,8,a,c,e}`), the modulus already leaks $p = 2$. When $N$ is odd, the next cheapest test—before touching Pollard's $\rho$ or ECM—is checking $\gcd$ against known moduli or small prime products.

---

## Factoring via Euclidean GCD & Batch Remainder Checks

Whether $N$ shares a factor with $2$ or with another key in a fleet, Euclidean $\gcd$ solves it in $O(\log^2 N)$ bit operations. In real security audits over thousands of keys, you compute the product tree $P = \prod N_i$ and test $\gcd(N_i, P / N_i)$ (Batch GCD); for smaller lab corpora, pairwise $\gcd$ is crystal clear and takes seconds:

```python
import math
from typing import Iterable, Optional, Tuple


def recover_rsa_private_exponent(n: int, e: int, p: int) -> int:
    """Computes private exponent d given modulus n = p * q and prime factor p."""
    if p <= 1 or n % p != 0:
        raise ValueError("p is not a nontrivial factor of n")
    q = n // p
    phi = (p - 1) * (q - 1)
    return pow(e, -1, phi)


def audit_moduli_for_shared_factors(moduli: Iterable[int]) -> list[Tuple[int, int, int]]:
    """Returns (idx_a, idx_b, shared_gcd) for any pair sharing a nontrivial factor."""
    items = list(moduli)
    findings = []
    for i in range(len(items)):
        # Catch trivial even or small-prime factors immediately
        small = math.gcd(items[i], 2 * 3 * 5 * 7 * 11 * 13)
        if 1 < small < items[i]:
            findings.append((i, -1, small))
        for j in range(i + 1, len(items)):
            g = math.gcd(items[i], items[j])
            if 1 < g < items[i] and g < items[j]:
                findings.append((i, j, g))
    return findings


def decrypt_int(c: int, d: int, n: int) -> bytes:
    pt_int = pow(c, d, n)
    return pt_int.to_bytes((pt_int.bit_length() + 7) // 8, "big")
```

Once `p` is recovered (`p = 2` in an even-modulus challenge, or `p = math.gcd(n1, n2)` in a shared-prime scenario), $\varphi(N) = (p - 1)(q - 1)$ and `pow(e, -1, phi)` yields $d$ directly. Note that Python 3.8+ supports modular inverses natively via `pow(e, -1, phi)` without external packages.

---

## Auditing Keygen Entropy in Containerized Labs

Why do shared primes happen outside CTFs? Usually because a service initializes its PRNG before the kernel CSPRNG finishes seeding (common on headless IoT boards and cloned VM snapshots), or because someone rolls a custom `random.randint()` prime picker instead of calling the OS `getrandom(2)` syscall.

```bash
# Check kernel CSPRNG readiness and available entropy on Linux
cat /proc/sys/kernel/random/entropy_avail
journalctl -k | grep -iE "random|crng init done" | tail -n 5

# Verify OpenSSL / Python cryptography pulls from OS CSPRNG rather than custom seeds
strace -e trace=getrandom openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out /dev/null 2>&1 | head -n 10
```

Seeing `getrandom(..., 0)` succeed confirms the user-space library waits for CSPRNG initialization rather than reading predictable state.

---

## Key-Generation Hygiene & Remediation

When fixing or replacing vulnerable RSA code, never implement textbook prime generation or raw `pow(m, e, n)` encryption in production. Use a vetted cryptographic library with standardized padding (`OAEP` with `SHA-256` for encryption, `PSS` for signatures) and at least 2048-bit (preferably 3072-bit) keys—or migrate to X25519/Ed25519 altogether:

```python
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, rsa

private_key = rsa.generate_private_key(public_exponent=65537, key_size=3072)
public_key = private_key.public_key()

ciphertext = public_key.encrypt(
    b"flag-or-session-secret",
    padding.OAEP(
        mgf=padding.MGF1(algorithm=hashes.SHA256()),
        algorithm=hashes.SHA256(),
        label=None,
    ),
)
plaintext = private_key.decrypt(
    ciphertext,
    padding.OAEP(
        mgf=padding.MGF1(algorithm=hashes.SHA256()),
        algorithm=hashes.SHA256(),
        label=None,
    ),
)
assert plaintext == b"flag-or-session-secret"
```

---

## Defensive Checklist

- **Audit existing certificates and SSH host keys** with Batch GCD after any VM cloning or firmware mass-provisioning event.
- **Forbid custom prime selection** (`random.Random`, seeded LCGs, or unseeded OpenSSL states) in favor of OS `getrandom()`-backed primitives.
- **Require OAEP/PSS padding** and reject moduli with `n.bit_length() < 2048` or `n % 2 == 0` at ingestion boundaries.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
