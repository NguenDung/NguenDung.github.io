---
title: "CryptoHack — Post-Quantum Intro: Learning With Errors (LWE) & ML-KEM (Kyber)"
description: "How NIST FIPS 203 ML-KEM protects TLS 1.3 key exchange against quantum threats — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-05-21"
slug: "cryptohack-lwe-and-ml-kem-kyber-post-quantum"
category: "Crypto"
series: "cryptohack"
seriesOrder: 28
difficulty: "Advanced"
tags: ["cryptohack", "crypto", "lattices", "modular-arithmetic"]
officialUrl: "https://cryptohack.org/"
featured: false
comments: true
readingTime: 5
---

Halloo — **SuiiKawaii** here! 👋✨ Classical public-key cryptography (RSA, Diffie-Hellman, ECDH) relies on factoring or discrete logarithms, both of which collapse under Shor's algorithm on a large fault-tolerant quantum computer. Today we bridge CryptoHack lattice intuition to **NIST FIPS 203 (ML-KEM / Kyber)**—the post-quantum key encapsulation mechanism now rolling out inside TLS 1.3!

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## From Linear Algebra to Learning With Errors (LWE)

Imagine publishing a public matrix $\mathbf{A} \in \mathbb{Z}_q^{m \times n}$ and a vector $\mathbf{b} = \mathbf{A}\mathbf{s} \pmod{q}$ for a secret vector $\mathbf{s} \in \mathbb{Z}_q^n$. Without noise, anyone can recover $\mathbf{s}$ in milliseconds using Gaussian elimination modulo $q$.

Regev's **Learning With Errors (LWE)** problem changes one detail: add a tiny, bounded error vector $\mathbf{e}$ drawn from a narrow distribution:

$$\mathbf{b} = \mathbf{A}\mathbf{s} + \mathbf{e} \pmod{q}$$

That small perturbation destroys Gaussian elimination—rounding errors blow up exponentially as rows are combined—and ties key recovery to worst-case hard lattice problems (such as GapSVP). Yet an authorized party who knows $\mathbf{s}$ can subtract $\mathbf{A}\mathbf{s}$ and cancel the small noise by rounding!

Here is a compact Python toy demo using Kyber's modulus $q = 3329$ to show how a single bit $m \in \{0, 1\}$ survives small LWE noise:

```python
import random

q = 3329  # NIST FIPS 203 prime modulus (supports fast 256-pt NTT)
n = 4

def dot_mod(u, v, mod):
    return sum(a * b for a, b in zip(u, v)) % mod

# KeyGen: secret s, public matrix A, noisy b = A*s + e (mod q)
rng = random.SystemRandom()
s = [rng.choice([-1, 0, 1]) for _ in range(n)]
A = [[rng.randrange(q) for _ in range(n)] for _ in range(n)]
e = [rng.choice([-1, 0, 1]) for _ in range(n)]
b = [(dot_mod(A[i], s, q) + e[i]) % q for i in range(n)]

# Encapsulate 1 bit m using small subset r in {0, 1}^n
m = 1
r = [rng.choice([0, 1]) for _ in range(n)]
u = [sum(r[i] * A[i][j] for i in range(n)) % q for j in range(n)]
v = (dot_mod(r, b, q) + m * (q // 2)) % q

# Decapsulate: compute v - s^T * u = r^T*e + m*(q//2) (mod q)
noisy_msg = (v - dot_mod(s, u, q)) % q
dist_to_half = min(abs(noisy_msg - q // 2), q - abs(noisy_msg - q // 2))
recovered = 1 if dist_to_half < q // 4 else 0
print(f"noisy_msg={noisy_msg}, recovered_bit={recovered}, match={recovered == m}")
```

---

## What Happens When Noise Vanishes? (CryptoHack Lab Intuition)

In lattice CTF challenges, bugs often stem from **zero-error samples**, **reused nonces**, or **oversized parameters** that turn LWE back into linear algebra. Notice how trivially $\mathbf{s}$ falls out mod $q$ when $\mathbf{e} = \mathbf{0}$:

```python
def gauss_mod_q(A_mat, b_vec, q):
    """Exact linear solver over Z_q when noise e == 0 (breaks noiseless LWE)."""
    n = len(b_vec)
    M = [row[:] + [b_vec[i]] for i, row in enumerate(A_mat)]
    for col in range(n):
        pivot = next(r for r in range(col, n) if M[r][col] % q != 0)
        M[col], M[pivot] = M[pivot], M[col]
        inv = pow(M[col][col], -1, q)
        M[col] = [(x * inv) % q for x in M[col]]
        for r in range(n):
            if r != col and M[r][col] != 0:
                factor = M[r][col]
                M[r] = [(M[r][c] - factor * M[col][c]) % q for c in range(n + 1)]
    return [M[i][n] for i in range(n)]

# If e == 0, A*s = b (mod q) solves s instantaneously:
b_noiseless = [dot_mod(A[i], s, q) for i in range(n)]
s_mod_q = [x if x <= q // 2 else x - q for x in gauss_mod_q(A, b_noiseless, q)]
assert s_mod_q == s
print("[!] Noiseless LWE broken via Gaussian elimination:", s_mod_q)
```

---

## How ML-KEM (FIPS 203) Scales LWE for Real Networks

Plain LWE requires huge $O(n^2)$ public keys. **ML-KEM** (standardized in **NIST FIPS 203** from CRYSTALS-Kyber) upgrades LWE to **Module-LWE (MLWE)**:

1. **Polynomial Ring $R_q = \mathbb{Z}_{3329}[X]/(X^{256}+1)$:** Matrices become tiny $k \times k$ blocks of 256-coefficient polynomials ($k = 2, 3, 4$ for ML-KEM-512, **ML-KEM-768**, and ML-KEM-1024).
2. **NTT Acceleration:** Because $3329 \equiv 1 \pmod{256}$, the **Number Theoretic Transform (NTT)** multiplies ring polynomials in $O(n \log n)$ integer operations—making ML-KEM-768 faster than X25519 in CPU cycles!
3. **Fujisaki-Okamoto (FO) Transform:** Raw LWE encryption is only CPA-secure (vulnerable to chosen-ciphertext decapsulation queries). ML-KEM applies the FO transform: during `Decaps`, it re-encrypts the recovered message and compares ciphertexts in constant time. If tampered, it performs **implicit rejection**—returning a pseudorandom key derived from a secret seed $z$ rather than an error oracle.

---

## Verifying Hybrid Post-Quantum TLS 1.3 (`X25519MLKEM768`)

Because lattice cryptanalysis is younger than ECC, major browsers and TLS stacks deploy **hybrid key exchange** (`X25519MLKEM768`), combining classical X25519 with ML-KEM-768 so an attacker must break **both** to recover the session secret—defeating "Harvest Now, Decrypt Later" collection today.

```bash
# Check available KEM and hybrid TLS groups in OpenSSL 3.5+
openssl list -kem-algorithms | grep -iE "mlkem|kyber"

# Inspect negotiated hybrid group against a local/lab TLS 1.3 server
openssl s_client -connect localhost:8443 -tls1_3 -groups X25519MLKEM768 -brief </dev/null
```

```text
CONNECTION ESTABLISHED
Protocol version: TLSv1.3
Ciphersuite: TLS_AES_256_GCM_SHA384
Server Temp Key: X25519MLKEM768
```

### Deployment Takeaways
- **Adopt ML-KEM-768 (Category 3) as the default baseline** and pair it with X25519 (`X25519MLKEM768`) for TLS 1.3 and SSH key exchange.
- **Avoid custom lattice samplers:** Generating centered binomial noise (`CBD`) and running FO re-encryption in constant time is notoriously subtle; always use vetted FIPS 203 implementations (OpenSSL 3.5+, BoringSSL, AWS-LC, or `liboqs`).
- **Audit packet/buffer limits:** An ML-KEM-768 encapsulation key is 1,184 bytes (ciphertext 1,088 bytes), so verify MTU fragmentation and TLS ClientHello limits on legacy middleboxes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
