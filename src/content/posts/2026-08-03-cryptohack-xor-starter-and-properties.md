---
title: "CryptoHack — XOR Starter & Algebraic Properties"
description: "CryptoHack XOR walkthrough: using commutativity, associativity, and self-inverse XOR properties to cancel keys cleanly in Python."
pubDate: "2025-07-05"
slug: "cryptohack-xor-starter-and-properties"
category: "Crypto"
series: "cryptohack"
seriesOrder: 3
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "xor", "automation", "pwntools"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 3
---

# CryptoHack — XOR Starter & Algebraic Properties

Halloo **SuiiKawaii** dessu!! XOR (`⊕`) is the single most important bitwise operator in cryptography! Let us nail its 4 algebraic laws in **CryptoHack XOR Starter & Properties**.

![Suisei](/assets/images/picoctf/suisei-1.gif)

## Task

1. XOR `"label"` with integer `13`.
2. Recover `FLAG` from a chain of XORed keys (`KEY1`, `KEY2 ^ KEY1`, `KEY2 ^ KEY3`, `FLAG ^ KEY1 ^ KEY3 ^ KEY2`).

---

## A little bit of Theory

- **Commutative:** `A ⊕ B = B ⊕ A`
- **Associative:** `(A ⊕ B) ⊕ C = A ⊕ (B ⊕ C)`
- **Identity:** `A ⊕ 0 = A`
- **Self-Inverse:** `A ⊕ A = 0` (so XORing a value twice cancels it out completely!).

---

## Solution

```python
# 1. XOR Starter
print("crypto{" + "".join(chr(ord(c) ^ 13) for c in "label") + "}")

# 2. Chained XOR helper
def bxor(a: bytes, b: bytes) -> bytes:
    return bytes(x ^ y for x, y in zip(a, b))

# Recover KEY2 = (KEY2 ^ KEY1) ^ KEY1, KEY3 = (KEY2 ^ KEY3) ^ KEY2,
# then FLAG = CT ^ KEY1 ^ KEY2 ^ KEY3!
```

---

## Troubleshooting & Defense

- If you have `pwntools` installed, `from pwn import xor` handles repeating-key XOR of mismatched byte lengths automatically.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
