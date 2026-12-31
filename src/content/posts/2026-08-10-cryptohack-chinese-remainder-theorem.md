---
title: "CryptoHack — Chinese Remainder Theorem (CRT)"
description: "CryptoHack Mathematics walkthrough: solving simultaneous modular congruences using the Chinese Remainder Theorem (essential for Hastad's RSA broadcast attack)."
pubDate: "2025-11-28"
slug: "cryptohack-chinese-remainder-theorem"
category: "Crypto"
series: "cryptohack"
seriesOrder: 5
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "modular-arithmetic", "rsa"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 5
---

# CryptoHack — Chinese Remainder Theorem (CRT)

Halloo **SuiiKawaii** dessu!! Once you master Extended GCD, the **Chinese Remainder Theorem (CRT)** becomes your sharpest tool for stitching fragmented modular leaks back together. Whether you are reconstructing a multi-prime RSA decryption or breaking textbook broadcast encryption, CRT turns tiny congruence clues into one exact integer.

![Suisei](/assets/images/picoctf/suisei-8.gif)

## Congruence System Breakdown

CryptoHack asks us to solve the following system of three simultaneous congruences:

$$
\begin{aligned}
x &\equiv 2 \pmod{5} \\
x &\equiv 3 \pmod{11} \\
x &\equiv 5 \pmod{17}
\end{aligned}
$$

Specifically, we want the unique solution $a \in [0, N - 1]$ where $N = 5 \times 11 \times 17 = 935$. Because $5$, $11$, and $17$ are pairwise coprime ($\gcd(n_i, n_j) = 1$ for $i \neq j$), CRT guarantees that exactly one integer $x$ modulo $935$ satisfies all three conditions simultaneously.

## Constructive Proof via Orthogonal Basis Elements

Rather than brute-forcing $935$ candidates (which fails instantly once moduli reach 1024 bits), we construct $x$ directly as a linear combination of basis terms $e_i$ that act like modular switches:

- $e_i \equiv 1 \pmod{n_i}$
- $e_i \equiv 0 \pmod{n_j}$ for every $j \neq i$

How do we build each $e_i$? Let $N = \prod_{k=1}^m n_k$ and define $N_i = N / n_i$. Since $N_i$ is the product of all *other* moduli, $N_i$ is automatically divisible by every $n_j$ ($j \neq i$), so $N_i \equiv 0 \pmod{n_j}$. Furthermore, because the moduli are pairwise coprime, $\gcd(N_i, n_i) = 1$, guaranteeing that the modular inverse $y_i = N_i^{-1} \bmod n_i$ exists. Multiplying them gives $e_i = N_i \cdot y_i$, and summing across all remainders $a_i$ produces:

$$x \equiv \sum_{i=1}^m a_i \cdot N_i \cdot y_i \pmod{N}$$

For our three congruences:
1. $N_1 = 187 \equiv 2 \pmod 5$, inverse $y_1 = 3$, term $= 2 \times 187 \times 3 = 1122$
2. $N_2 = 85 \equiv 8 \pmod{11}$, inverse $y_2 = 7$, term $= 3 \times 85 \times 7 = 1785$
3. $N_3 = 55 \equiv 4 \pmod{17}$, inverse $y_3 = 13$, term $= 5 \times 55 \times 13 = 3575$

## Implementation & Hand-Verified Walkthrough

Here is a clean, production-safe Python implementation that explicitly validates pairwise coprimality before computing the modular reconstruction:

```python
import math

def solve_crt(remainders: list[int], moduli: list[int]) -> tuple[int, int]:
    if len(remainders) != len(moduli) or not moduli:
        raise ValueError("Remainders and moduli must be non-empty and equal length")

    for i in range(len(moduli)):
        for j in range(i + 1, len(moduli)):
            if math.gcd(moduli[i], moduli[j]) != 1:
                raise ValueError(f"Moduli {moduli[i]} and {moduli[j]} are not coprime")

    N = math.prod(moduli)
    total = 0
    for a, n in zip(remainders, moduli):
        Ni = N // n
        yi = pow(Ni, -1, n)
        total += (a % n) * Ni * yi

    return total % N, N

remainders = [2, 3, 5]
moduli = [5, 11, 17]
x, N = solve_crt(remainders, moduli)
print(f"x = {x} (mod {N})")
for a, n in zip(remainders, moduli):
    assert x % n == a
    print(f"Verify: {x} % {n:2d} == {x % n}")
```

```text
x = 872 (mod 935)
Verify: 872 %  5 == 2
Verify: 872 % 11 == 3
Verify: 872 % 17 == 5
```

Notice that $1122 + 1785 + 3575 = 6482$, and $6482 \bmod 935 = 872$. Every single residue matches.

## Real-World Crypto Impact: Hastad's Broadcast & RSA-CRT

Why does CRT appear in nearly every intermediate CTF crypto event? Two major reasons:

- **RSA-CRT Speedup (and Fault Attacks)**: Hardware and TLS libraries accelerate RSA signing by computing $m_p = c^{d \bmod (p-1)} \bmod p$ and $m_q = c^{d \bmod (q-1)} \bmod q$ independently, then recombining them via CRT. However, if a single cosmic-ray or voltage glitch corrupts $m_q$ into $m'_q$ during signing, the resulting signature $s'$ satisfies $s'^e \equiv m \pmod p$ but $s'^e \not\equiv m \pmod q$, letting an attacker factor $N$ instantly via $\gcd(s'^e - m, N) = p$ (the **Bellcore attack**).
- **Håstad's Broadcast Attack**: If a server sends the same unpadded message $m$ to three recipients using $e = 3$ and distinct public moduli $N_1, N_2, N_3$, an eavesdropper captures $c_i \equiv m^3 \pmod{N_i}$. Applying CRT reconstructs $C \equiv m^3 \pmod{N_1 N_2 N_3}$. Because $m < \min(N_i)$, we have $m^3 < N_1 N_2 N_3$, so an exact integer cube root recovers $m$ completely:

```python
import math

def hastad_e3_attack(ciphertexts: list[int], moduli: list[int]) -> int:
    c_combined, _ = solve_crt(ciphertexts, moduli)
    lo, hi = 0, 1 << ((c_combined.bit_length() + 2) // 3 + 1)
    while lo < hi:
        mid = (lo + hi) // 2
        if mid ** 3 < c_combined:
            lo = mid + 1
        else:
            hi = mid
    if lo ** 3 != c_combined:
        raise ValueError("Combined value is not an exact cube")
    return lo
```

## Edge Cases & Non-Coprime Moduli

What if two moduli share a common factor $g = \gcd(n_1, n_2) > 1$? A solution exists if and only if $a_1 \equiv a_2 \pmod g$. When that compatibility condition holds, you can fold two congruences iteratively using `egcd(n1, n2)` and update the combined modulus to $\text{lcm}(n_1, n_2) = (n_1 \cdot n_2) // g$. Checking compatibility up front prevents silent wrong answers in multi-stage Pohlig–Hellman or leaking-LSB challenges.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Suihi](/assets/images/advice/suihi.gif)
