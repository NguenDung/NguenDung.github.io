---
title: "CryptoHack — XOR Starter & Algebraic Properties"
description: "CryptoHack XOR walkthrough: using commutativity, associativity, and self-inverse XOR properties to cancel keys cleanly in Python."
pubDate: "2025-08-02"
slug: "cryptohack-xor-starter-and-properties"
category: "Crypto"
series: "cryptohack"
seriesOrder: 2
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "xor", "automation", "pwntools"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 4
---

Halloo — **SuiiKawaii** dessu!! ✨ Bitwise **XOR (`⊕`)** sits at the heart of stream ciphers, AES-CTR, CBC chaining, and half of CryptoHack's introductory track. Once you internalize its four algebraic laws, seemingly tangled multi-key XOR puzzles collapse in seconds!

![Suisei](/assets/images/picoctf/suisei-1.gif)

---

## Why XOR Acts Like Addition Modulo 2

For individual bits $a, b \in \{0, 1\}$, `a ^ b` outputs `1` only when the bits differ—which is mathematically identical to addition in the finite field $\mathbb{F}_2$ ($a + b \bmod 2$). Extending that bitwise across bytes gives four priceless algebraic properties:

1. **Commutativity:** $A \oplus B = B \oplus A$ (order doesn't matter).
2. **Associativity:** $(A \oplus B) \oplus C = A \oplus (B \oplus C)$ (grouping doesn't matter).
3. **Identity Element:** $A \oplus 0 = A$ (XORing with zero bytes changes nothing).
4. **Self-Inverse:** $A \oplus A = 0$ (XORing any value with itself erases it completely!).

Combine laws 2, 3, and 4 and you get encryption's simplest involution: $(P \oplus K) \oplus K = P \oplus (K \oplus K) = P \oplus 0 = P$.

---

## Solving XOR Starter & Chained Key Cancellation

In CryptoHack's **XOR Starter**, you XOR every character of `"label"` with integer `13`. In **XOR Properties**, you are given four hex blobs representing chained XOR combinations (`KEY1`, `KEY2 ^ KEY1`, `KEY2 ^ KEY3`, and `FLAG ^ KEY1 ^ KEY3 ^ KEY2`) and must isolate `FLAG` by cancelling keys cleanly:

```python
from itertools import cycle

def bxor(a: bytes, b: bytes) -> bytes:
    """Fixed-length byte-by-byte XOR."""
    return bytes(x ^ y for x, y in zip(a, b))

# 1. XOR Starter: XOR each byte of "label" with 13
starter = "".join(chr(ord(c) ^ 13) for c in "label")
print(f"XOR Starter: crypto{{{starter}}}")

# 2. XOR Properties: Algebraic cancellation of chained keys (lab-simulated values)
key1 = bytes.fromhex("a6c8b6733c9b22de7bc0253266a3867df55acde8635e19c73313")
k2_xor_k1 = bytes.fromhex("37dcb292030faa90d07eec17e3b1c6d8daf94c35d4c9391a5be2")
k2_xor_k3 = bytes.fromhex("c1545756687e7573db23aa1c3452a098b71a7fbf0fddddde5fc1")
ct = bytes.fromhex("04ee9855208a2cd59091d04767ae47963170d1660df7f56f5faf")

# Cancel KEY1 to get KEY2, then cancel KEY2 to get KEY3, then cancel all three
key2 = bxor(k2_xor_k1, key1)
key3 = bxor(k2_xor_k3, key2)
pt = bxor(bxor(bxor(ct, key1), key2), key3)
print("Recovered:", pt.decode("ascii"))
```

Notice we didn't need to know a single random byte of `key2` or `key3` ahead of time—associativity and self-inversion let us peel off each layer cleanly.

---

## Crib-Dragging Repeating-Key XOR (`crypto{` Prefix)

When a challenge (or sloppy legacy software) encrypts data with a **short repeating key**, XOR leaks everything as soon as you know a few plaintext bytes—called a **crib**. Since every CryptoHack flag starts with `crypto{` (7 bytes!), XORing the first 7 ciphertext bytes with `b"crypto{"` directly outputs the first 7 bytes of the key!

```python
from itertools import cycle

def xor_repeat(data: bytes, key: bytes) -> bytes:
    return bytes(d ^ k for d, k in zip(data, cycle(key)))

# Suppose a 7-byte secret key encrypted a flag starting with "crypto{"
secret_key = b"st4rl1t"
ciphertext = xor_repeat(b"crypto{x0r_r3p34t_k3y}", secret_key)

# Attacker knows only the 7-byte crib b"crypto{" and ciphertext!
crib = b"crypto{"
recovered_key = bytes(c ^ p for c, p in zip(ciphertext[:len(crib)], crib))
recovered_pt = xor_repeat(ciphertext, recovered_key)

print("Ciphertext hex:", ciphertext.hex())
print("Recovered key :", recovered_key)
print("Recovered flag:", recovered_pt.decode())
```

```text
Ciphertext hex: 10064d02185e0f0b44462d1e02044040402d07020d0e
Recovered key : b'st4rl1t'
Recovered flag: crypto{x0r_r3p34t_k3y}
```

If you have `pwntools` installed, `from pwn import xor` handles mixed-length repeating-key XOR automatically (`xor(ciphertext, recovered_key)`), saving boilerplate in timed CTFs.

```python
import hmac
from pwn import xor

pt = xor(bytes.fromhex("10064d02185e0f0b44462d1e02044040402d07020d0e"), b"st4rl1t")
assert hmac.compare_digest(pt, b"crypto{x0r_r3p34t_k3y}")
```

---

## Many-Time Pad & Defensive Lessons

The exact same algebra breaks **stream ciphers** (like AES-CTR or ChaCha20) whenever a keystream $KS$ is reused across two plaintexts:

$$C_1 \oplus C_2 = (P_1 \oplus KS) \oplus (P_2 \oplus KS) = P_1 \oplus P_2$$

### Engineering Takeaways
- **Never roll "XOR obfuscation" for secrets:** Repeating-key XOR falls instantly to known-plaintext headers (`{"`, `HTTP/`, `crypto{`) or Kasiski/Hamming-distance key-length estimation.
- **One-Time Pad (OTP) ≠ Integrity:** Even a truly random, single-use OTP key has zero authentication—an attacker who flips bit $i$ in the ciphertext flips bit $i$ in the decrypted plaintext. Always use an **AEAD** construction (AES-GCM or ChaCha20-Poly1305) instead.
- **Use constant-time equality checks:** When verifying authentication tags or MACs derived after XOR operations, use `hmac.compare_digest(a, b)` rather than `==` to prevent byte-by-byte timing leaks.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
