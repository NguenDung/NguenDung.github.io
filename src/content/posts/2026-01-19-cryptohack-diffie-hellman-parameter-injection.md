---
title: "CryptoHack — Diffie-Hellman Parameter Injection & Subgroup Validation"
description: "Why unauthenticated Diffie-Hellman key exchange breaks when peers accept arbitrary p, g, or public keys without checking subgroup order."
pubDate: "2026-01-19"
slug: "cryptohack-diffie-hellman-parameter-injection"
category: "Crypto"
series: "cryptohack"
seriesOrder: 22
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "diffie-hellman", "modular-arithmetic", "aes"]
officialUrl: "https://cryptohack.org/challenges/diffie-hellman/"
comments: true
readingTime: 5
---

Halloo **SuiiKawaii** dessu!! ✨ Classic **Diffie-Hellman** protects against passive eavesdroppers, *not* active parameter tampering! CryptoHack's Parameter Injection challenges show exactly what breaks when peers skip validation.

![Suisei Protections](/assets/images/protections/sui.gif)

## What Goes Wrong Without Validation
- **Forcing $g = 1$ or $A = p$:** If an active MITM replaces the public key $A = g^a \bmod p$ with $p$ (or $0$, or $1$), then Bob computes $S = A^b \bmod p = 0$ (or $1$) — turning the derived AES session key into `SHA1("0")` or `SHA1("1")`!
- **Small Subgroup Confinement:** Choosing a generator $g$ of tiny order forces the shared secret into a tiny enumerable set of values.

## Safe Modern Practice
1. Always **authenticate** DH exchanges with signatures/certificates (TLS 1.3).
2. Validate received public keys strictly ($1 < A < p - 1$ and safe-prime subgroup checks) — or better yet, use **X25519**, which enforces clean subgroup behavior by design!

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
