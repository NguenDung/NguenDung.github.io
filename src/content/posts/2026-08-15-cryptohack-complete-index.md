---
title: "CryptoHack — Complete Applied Crypto Index"
description: "Complete index of my CryptoHack Python cryptography walkthroughs covering encodings, XOR, modular arithmetic, AES modes, Diffie-Hellman, and RSA."
pubDate: "2026-02-18"
slug: "cryptohack-complete-index"
category: "Crypto"
series: "cryptohack"
seriesOrder: -1
isSeriesIndex: true
difficulty: "Intermediate"
tags: ["cryptohack", "crypto", "modular-arithmetic", "rsa", "aes", "xor"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 4
---

# CryptoHack — Complete Applied Crypto Index

Halloo **SuiiKawaii** dessu!! Welcome to my **CryptoHack** study archive — pure math, crisp Python scripts, and zero hand-waving!! 🗣️🔥🔥

![Suisei Crypto](/assets/images/crypto/sui.gif)

## Introduction

[**CryptoHack**](https://cryptohack.org/) is hands-down the best modern platform for learning **applied cryptography** through code — taking you from clean byte/hex/XOR fundamentals all the way through finite fields, AES modes, Diffie-Hellman, and RSA attacks.

---

## Challenges Index (17 Walkthroughs)

- 🔐 **ASCII, Hex & Base64 Pipelines**
  [Read post →](/posts/cryptohack-ascii-hex-base64/) — CryptoHack General walkthrough: converting between integer arrays, hex strings, raw bytes, and Base64 cleanly using Python 3 standard library.
- 🔐 **Bytes and Big Integers**
  [Read post →](/posts/cryptohack-bytes-and-big-integers/) — CryptoHack General walkthrough: converting arbitrary-precision RSA/crypto integers to UTF-8 bytes and back with PyCryptodome long_to_bytes.
- 🔐 **XOR Starter & Algebraic Properties**
  [Read post →](/posts/cryptohack-xor-starter-and-properties/) — CryptoHack XOR walkthrough: using commutativity, associativity, and self-inverse XOR properties to cancel keys cleanly in Python.
- 🔐 **Favourite Byte (Single-Byte XOR)**
  [Read post →](/posts/cryptohack-favourite-byte-single-xor/) — CryptoHack XOR walkthrough: brute-forcing all 256 single-byte XOR keys and scoring printable ASCII / known crib prefixes.
- 🔐 **Repeating-Key XOR Crib Attack**
  [Read post →](/posts/cryptohack-you-either-know-xor-you-dont/) — CryptoHack XOR walkthrough for You Either Know, XOR You Don't: recovering a multi-byte repeating XOR key from the known crypto{ prefix.
- 🔐 **Lemur XOR (Visual Key Reuse)**
  [Read post →](/posts/cryptohack-lemur-xor-image-overlay/) — CryptoHack visual crypto walkthrough: combining two RGB PNG images encrypted with the same key via pixel-wise XOR using Pillow & NumPy.
- 🔐 **GCD & Extended Euclidean Algorithm**
  [Read post →](/posts/cryptohack-gcd-and-extended-euclidean/) — CryptoHack Mathematics walkthrough: computing Greatest Common Divisors and Bezout coefficients (u, v) via the Extended Euclidean Algorithm.
- 🔐 **Modular Arithmetic & Fermat's Little Theorem**
  [Read post →](/posts/cryptohack-modular-arithmetic-and-fermat/) — CryptoHack Mathematics walkthrough: fast modular exponentiation, Fermat's Little Theorem, and computing modular inverses mod prime p.
- 🔐 **Quadratic Residues & Euler's Criterion**
  [Read post →](/posts/cryptohack-quadratic-residues/) — CryptoHack Mathematics walkthrough: testing quadratic residues modulo prime p using Euler's Criterion and finding modular square roots.
- 🔐 **Chinese Remainder Theorem (CRT)**
  [Read post →](/posts/cryptohack-chinese-remainder-theorem/) — CryptoHack Mathematics walkthrough: solving simultaneous modular congruences using the Chinese Remainder Theorem (essential for Hastad's RSA broadcast attack).
- 🔐 **AES Structure: Matrices, SubBytes & ShiftRows**
  [Read post →](/posts/cryptohack-aes-keyed-permutations-and-sbox/) — CryptoHack Symmetric Cryptography notes: understanding how AES maps 16-byte blocks into 4x4 state matrices, SubBytes S-Box lookups, and ShiftRows.
- 🔐 **AES Modes of Operation (ECB vs CBC)**
  [Read post →](/posts/cryptohack-modes-of-operation-ecb-vs-cbc/) — CryptoHack Symmetric walkthrough: comparing stateless AES-ECB block determinism against chained AES-CBC encryption and IV design.
- 🔐 **RSA Starter 1 → 4 (Keygen & Decryption)**
  [Read post →](/posts/cryptohack-rsa-starter-1-to-4/) — CryptoHack RSA walkthrough: modular exponentiation, textbook RSA encryption, computing Euler totient phi(N), and deriving private exponent d.
- 🔐 **RSA Small Public Exponent (e = 3 Root)**
  [Read post →](/posts/cryptohack-rsa-small-exponent-e3/) — CryptoHack RSA pitfall walkthrough: why unpadded RSA with e = 3 breaks via a direct integer cube root when m^3 < N.
- 🔐 **RSA Shared Prime Factor (Batch GCD)**
  [Read post →](/posts/cryptohack-rsa-shared-prime-gcd/) — CryptoHack RSA pitfall walkthrough: factoring two weak RSA moduli instantly via Euclid's math.gcd(N1, N2) when entropy pools reuse a prime.
- 🔐 **Diffie-Hellman Starter 1 → 3**
  [Read post →](/posts/cryptohack-diffie-hellman-starter-1-to-3/) — CryptoHack Diffie-Hellman walkthrough: working in multiplicative groups Z_p*, testing primitive root generators, and computing shared secrets.
- 🔐 **Baby-Step Giant-Step (Discrete Log)**
  [Read post →](/posts/cryptohack-discrete-log-and-baby-step-giant-step/) — CryptoHack Diffie-Hellman walkthrough: solving small discrete logarithms g^x ≡ h (mod p) in O(sqrt(p)) time using Shank's Baby-Step Giant-Step algorithm.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
