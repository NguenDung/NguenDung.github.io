---
title: "CryptoHack — Static Diffie-Hellman: Small-Subgroup Confinement & X25519"
description: "Preventing small-subgroup leakage with ephemeral keys and RFC 7748 X25519 — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-12-07"
slug: "cryptohack-additive-and-static-dh-subgroup-audit"
category: "Crypto"
series: "cryptohack"
seriesOrder: 23
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "diffie-hellman", "networking"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo~ **SuiiKawaii** here! 💙☄️ Diffie-Hellman key exchange feels rock-solid when parameters are large—until a service reuses a **static** private exponent $a$ and skips validating the peer's public share $B$. In CryptoHack's **Additive** and **Static Client** challenges, we see how bad group structure or missing subgroup checks let an analyst confine shared secrets into tiny subgroups and recover $a$ piece by piece. Let's trace the math and show how ephemeral **X25519** eliminates the trap.

![Suisei Intro](/assets/images/advice/book.gif)

---

## 1. Additive Groups vs. Multiplicative Small Subgroups

In CryptoHack's **Additive** challenge, the protocol swaps modular exponentiation $g^a \bmod p$ for scalar multiplication $a \cdot g \bmod p$. Because $\mathbb{Z}_p$ is an additive group with a trivial inverse, knowing $g$ and $A = a \cdot g \bmod p$ reveals the private scalar in one division: $a \equiv A \cdot g^{-1} \pmod p$.

In **Static Client** (multiplicative $\mathbb{F}_p^*$), the problem is subtler. The server holds a long-lived secret $a$ and public key $A = g^a \bmod p$, and replies to arbitrary client shares $B$ with encrypted data keyed by $S = B^a \bmod p$ (or reveals $S$ directly in a diagnostic lab). If the group order $p - 1$ factors into smooth primes $\prod q_i^{e_i}$—or if the server fails to verify that $B$ lies in the prime-order subgroup—an auditor can force $S$ into a tiny subgroup of order $r$:

$$B = g^{(p-1)/r} \bmod p \implies B^r \equiv 1 \pmod p$$

Because $B$ has order $r$, $S = B^a \bmod p$ can take at most $r$ distinct values, revealing $a \bmod r$ almost instantly.

---

## 2. Lab Walkthrough: Subgroup Confinement & CRT Reconstruction

Once we collect residues $a \equiv a_i \pmod{q_i}$ across enough pairwise-coprime small factors $q_i \mid (p - 1)$ such that $\prod q_i > p$, the **Chinese Remainder Theorem (CRT)** reconstructs $a$ uniquely:

```python
import math

def crt(remainders: list[int], moduli: list[int]) -> int:
    total_m = math.prod(moduli)
    acc = 0
    for r_i, m_i in zip(remainders, moduli):
        m_other = total_m // m_i
        inv = pow(m_other, -1, m_i)
        acc = (acc + r_i * m_other * inv) % total_m
    return acc

def recover_static_secret(p: int, g: int, small_factors: list[int], oracle_fn) -> int:
    residues, mods = [], []
    for q in small_factors:
        h = pow(g, (p - 1) // q, p)  # Element of exact small order q
        shared = oracle_fn(h)        # Server computes h^a mod p without validating order
        for cand in range(q):
            if pow(h, cand, p) == shared:
                residues.append(cand)
                mods.append(q)
                break
    return crt(residues, mods)
```

Testing against a simulated lab server with smooth prime factors demonstrates full recovery in milliseconds:

```text
[*] Probing 14 small prime factors of (p - 1)...
[+] q=17   -> a mod 17 = 9
[+] q=59   -> a mod 59 = 41
...
[+] Reconstructed secret a (128-bit); pow(g, a, p) == A -> True
```

Notice that even if the oracle only returns `AES(SHA256(S), known_or_fixed_pt)`, $r$ is small enough (e.g., $r < 2^{20}$) that testing each candidate $h^k \bmod p$ offline against the returned ciphertext recovers $a \bmod r$ without extra server queries.

---

## 3. Hardening Legacy FFDH vs. Migrating to Ephemeral X25519

If a legacy protocol must use finite-field Diffie-Hellman (FFDH) with static or semi-static keys, always use a standardized **RFC 7919** safe prime $p = 2q + 1$ (where $q$ is prime) and validate every incoming public share before computing $B^a \bmod p$:

```python
def validate_safe_prime_share(peer_pub: int, p: int) -> None:
    q = (p - 1) // 2
    if not (2 <= peer_pub <= p - 2):
        raise ValueError("Peer public key out of range")
    if pow(peer_pub, q, p) != 1:
        raise ValueError("Peer public key outside prime-order subgroup")
```

For new systems, avoid finite-field DH completely and deploy **ephemeral X25519 (RFC 7748)** paired with **HKDF**:
- Curve25519 has prime subgroup order $\ell \approx 2^{252}$ and cofactor $8$; X25519 clamps scalars (clearing the low 3 bits) so small-subgroup components vanish automatically.
- Ephemeral keys (`eph_priv`) mean each session uses a fresh random scalar, giving forward secrecy and rendering any per-session leakage useless.

```python
from cryptography.hazmat.primitives.asymmetric import x25519
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives import hashes

eph_priv = x25519.X25519PrivateKey.generate()
peer_pub = x25519.X25519PrivateKey.generate().public_key()  # Peer's ephemeral share

raw_shared = eph_priv.exchange(peer_pub)
if raw_shared == b"\x00" * 32:
    raise ValueError("Rejected contributory-less / all-zero X25519 output")

session_key = HKDF(
    algorithm=hashes.SHA256(),
    length=32,
    salt=None,
    info=b"starlight-session-v1",
).derive(raw_shared)
```

---

## 4. Diffie-Hellman Protocol Checklist

- **Rotate to ephemeral keys:** Never reuse static DH exponents across unauthenticated key exchanges; prefer TLS 1.3 ECDHE/X25519.
- **Reject weak subgroups:** For FFDH, enforce RFC 7919 safe primes ($p = 2q + 1$) and verify $2 \le B \le p - 2$ plus $B^q \equiv 1 \pmod p$.
- **Check X25519 all-zero output:** Reject contributory-less zero shared secrets before passing output to a KDF.
- **Always apply a KDF:** Pass raw Diffie-Hellman group elements through HKDF-SHA256 with transcript context in `info` rather than using raw $S$ as a symmetric key.

---

## Thanks for reading!

Keep your subgroups prime-order and your keys ephemeral — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
