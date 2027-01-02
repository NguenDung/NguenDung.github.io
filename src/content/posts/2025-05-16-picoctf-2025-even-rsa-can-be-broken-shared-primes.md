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
readingTime: 6
---

Teams routinely debate 2048-bit versus 4096-bit RSA keys and padding oracles while overlooking a much simpler failure mode: **whether the prime generator actually produced independent odd primes**. Factoring a well-formed 2048-bit modulus with the General Number Field Sieve sits well outside practical reach, yet if one factor equals $2$ or shows up inside another host's public key, factoring collapses to $O(\log^2 N)$ arithmetic. **picoCTF 2025 — Even RSA Can Be Broken** strips that assumption down to its bare essentials and opens the door to how real PKI and SSH key-fleet audits work.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## When Factoring Stops Being Hard

Textbook RSA relies on $N = p \cdot q$, Euler's totient $\varphi(N) = (p - 1)(q - 1)$, and a private exponent satisfying $e \cdot d \equiv 1 \pmod{\varphi(N)}$. The hardness assumption holds **only** when $p$ and $q$ are large, independent, randomly sampled primes. Break either condition and the modulus falls apart without touching advanced sieving algorithms:

1. **Degenerate parity ($p = 2$):** Every prime greater than $2$ is odd. If a flawed prime-generation routine accidentally selects $p = 2$ (the challenge's namesake pun), then $N = 2q$ is even, $\gcd(N, 2) = 2$, and $q = N / 2$ immediately. Note also that $\varphi(N) = (2 - 1)(q - 1) = q - 1$, provided $\gcd(e, q - 1) = 1$.
2. **Shared primes across devices ($N_1 = p \cdot q_1, N_2 = p \cdot q_2$):** When headless embedded appliances, IoT routers, or cloned VM images generate RSA keys before the kernel CSPRNG has collected enough boot entropy, two different devices can draw the same prime $p$ and a different second prime $q_i$. Computing $\gcd(N_1, N_2)$ via Euclid's algorithm yields $p$ in microseconds—the exact mechanism behind the 2012 *Mining Your Ps and Qs* (Heninger et al.) internet-wide TLS/SSH scan.

---

## Sanity-Checking Public Keys & Modulus Parity

Before reaching for Pollard's $\rho$, ECM, or FactorDB, inspect the raw key parameters directly. Checking bit length, public exponent, and modulus parity takes a single command:

```bash
# Inspect an RSA public key in PEM format
openssl rsa -pubin -in pubkey.pem -text -noout

# Check modulus bit length, parity, and small-prime divisibility
python3 -c '
import math
n = int(open("modulus.txt").read().strip(), 0)
print(f"bit_length={n.bit_length()}  even={n % 2 == 0}  gcd_small={math.gcd(n, 2*3*5*7*11*13)}")
'
```

In hexadecimal (`openssl ... -text`), an even modulus stands out visually because its final hex character belongs to `{0, 2, 4, 6, 8, a, c, e}`. If `n % 2 == 0` or `gcd_small > 1`, factorization is already finished.

---

## Scaling from Pairwise GCD to Batch GCD

Pairwise `math.gcd(n_i, n_j)` works cleanly for a handful of keys, requiring $O(M^2)$ GCD calls across $M$ moduli. Over an enterprise fleet of 100,000 TLS certificates or SSH host keys, $M^2 / 2 \approx 5 \times 10^9$ big-integer GCDs would crawl. Defenders use Daniel J. Bernstein's **Batch GCD** algorithm instead, building a binary product tree and walking down a remainder tree in $O(M \log^2 M)$ time:

```text
Product Tree (bottom-up)               Remainder Tree (top-down)
------------------------               -------------------------
        P = N1*N2*N3*N4                           P mod (N1*N2*N3*N4)
         /           \                            /                \
     N1*N2           N3*N4               P mod (N1*N2)^2    P mod (N3*N4)^2
     /   \           /   \                /         \        /         \
    N1    N2        N3    N4          r1=P%N1^2   r2=P%N2^2  ...       ...
                                         |
                                  gcd(N1, r1 // N1) -> shared factor or 1!
```

The trick behind `r1 // N1` is clean: since `P` is divisible by `N1`, `P mod N1^2` equals `N1 * ((P / N1) mod N1)`. Dividing out `N1` leaves `(P / N1) mod N1`, whose GCD with `N1` reveals any prime factor that `N1` shares with **any** other modulus in the entire corpus.

Here is a self-contained implementation covering both single-modulus recovery (when $p = 2$ or a small prime) and multi-key Batch GCD auditing:

```python
import math
from typing import Sequence


def recover_rsa_private_exponent(n: int, e: int, p: int) -> int:
    """Computes private exponent d given n = p * q and nontrivial factor p."""
    if p <= 1 or n % p != 0:
        raise ValueError("p is not a nontrivial factor of n")
    q = n // p
    phi = (p - 1) * (q - 1)
    if math.gcd(e, phi) != 1:
        raise ValueError("e is not invertible modulo phi(n)")
    return pow(e, -1, phi)


def batch_gcd(moduli: Sequence[int]) -> list[int]:
    """Returns g_i = gcd(N_i, prod_{j != i} N_j) for each modulus in O(M log^2 M)."""
    if not moduli:
        return []

    # 1. Build product tree
    tree: list[list[int]] = [list(moduli)]
    while len(tree[-1]) > 1:
        cur = tree[-1]
        nxt = [cur[i] * cur[i + 1] for i in range(0, len(cur) - 1, 2)]
        if len(cur) % 2 == 1:
            nxt.append(cur[-1])
        tree.append(nxt)

    # 2. Walk down remainder tree
    remainders = tree[-1]
    for level in reversed(tree[:-1]):
        next_rem = []
        for idx, node in enumerate(level):
            parent_rem = remainders[idx // 2]
            next_rem.append(parent_rem % (node * node))
        remainders = next_rem

    return [math.gcd(n, r // n) for n, r in zip(moduli, remainders)]


def decrypt_int(c: int, d: int, n: int) -> bytes:
    pt_int = pow(c, d, n)
    return pt_int.to_bytes((pt_int.bit_length() + 7) // 8, "big")
```

Two practical edge cases trip up quick solvers when `p = 2`: first, if `gcd(e, q - 1) != 1` (notably when `e` is even, though standard RSA uses odd `e = 65537`), `pow(e, -1, phi)` raises `ValueError` and requires taking roots modulo `q` directly; second, `batch_gcd` returns `N_i` itself (rather than `1`) if two identical moduli appear in the input list, so always deduplicate keys before running the tree to distinguish cloned keys from shared-prime collisions.

---

## Auditing Kernel Entropy & Modern Keygen

Outside CTFs, shared-prime disasters trace back to low-entropy boot environments—containers or embedded boards generating SSH host keys before the kernel CSPRNG initializes—or custom PRNG wrappers (`random.Random` instead of `os.urandom` / `getrandom(2)`). You can verify both kernel readiness and library behavior directly on Linux:

```bash
# Confirm Linux CSPRNG initialization and available entropy
cat /proc/sys/kernel/random/entropy_avail
journalctl -k | grep -iE "random|crng init done" | tail -n 5

# Trace OpenSSL keygen to verify it blocks/reads from OS getrandom(2)
strace -e trace=getrandom openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out /dev/null 2>&1 | head -n 10
```

When remediating vulnerable services, never implement custom prime selection or raw `pow(m, e, n)` textbook RSA in application code. Use a vetted cryptographic library with `OAEP` (encryption) or `PSS` (signatures) and at least 3072-bit RSA keys—or migrate to X25519/Ed25519 where keys are uniform 32-byte scalars rather than prime products:

```python
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, rsa

private_key = rsa.generate_private_key(public_exponent=65537, key_size=3072)
public_key = private_key.public_key()

ciphertext = public_key.encrypt(
    b"session-secret",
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
assert plaintext == b"session-secret"
```

---

## Production Hardening & Fleet Auditing

- **Run Batch GCD after mass provisioning:** Whenever VMs are cloned from golden images or embedded devices are flashed in batches, collect all public TLS/SSH keys and run `batch_gcd()` to catch both identical keys and shared-prime pairs.
- **Reject malformed moduli at ingestion:** In internal CAs, ACME endpoints, and SSH key upload APIs, explicitly reject RSA public keys with `n.bit_length() < 2048`, `n % 2 == 0`, or small prime factors via `math.gcd(n, primorial)` before signing or trusting them.
- **Defer first-boot keygen until CSPRNG readiness:** Ensure systemd units or initramfs scripts generate host keys only after `crng init done` via `getrandom(2)`.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
