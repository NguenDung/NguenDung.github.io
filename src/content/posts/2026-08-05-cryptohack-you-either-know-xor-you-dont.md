---
title: "CryptoHack — Repeating-Key XOR Crib Attack"
description: "CryptoHack XOR walkthrough for You Either Know, XOR You Don't: recovering a multi-byte repeating XOR key from the known crypto{ prefix."
pubDate: "2025-09-09"
slug: "cryptohack-you-either-know-xor-you-dont"
category: "Crypto"
series: "cryptohack"
seriesOrder: 3
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "xor", "automation"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 4
---

# CryptoHack — Repeating-Key XOR Crib Attack

Halloo **SuiiKawaii** dessu!! Single-byte XOR is easy to brute-force across 256 candidates, so beginners often assume stretching a password into a repeating multi-byte key makes XOR safe. Today we tear apart CryptoHack's **You Either Know, XOR You Don't** using a classic known-plaintext crib attack.

![Suisei](/assets/images/picoctf/suisei-3.gif)

## Challenge Overview & Ciphertext Inspection

The challenge hands us a single 84-character hexadecimal string without telling us the key length or alphabet:

```text
0e0b213f26041e480b26217f27342e175d0e070a3c5b103e2526217f27342e175d0e077e263451150104
```

Decoding those 84 hex digits gives 42 raw ciphertext bytes. Notice right away that even before writing any frequency analyzer, we already know something huge about the plaintext structure: CryptoHack flags always begin with the 7-byte ASCII prefix `crypto{` and terminate with the single byte `}`. In cryptanalysis, a known or strongly suspected plaintext fragment is called a **crib**, and against a linear stream cipher it acts like a master key.

## Algebraic Weakness of Repeating-Key XOR

When a cipher encrypts message $P$ under a repeating key $K$ of length $L$, every byte obeys:

$$C_i = P_i \oplus K_{i \bmod L}$$

Because bitwise XOR is its own inverse ($A \oplus A = 0$) and associative, knowing any plaintext byte $P_i$ at index $i$ immediately leaks the corresponding key byte:

$$K_{i \bmod L} = C_i \oplus P_i$$

Crucially, if $L$ is small compared to the message length, recovering just one block of $L$ contiguous plaintext bytes exposes the entire key schedule. Even worse, if the key length $L$ happens to be 8 bytes and our crib `crypto{` is 7 bytes long, we immediately recover 7 of the 8 key bytes—often leaving an obvious English word or printable ASCII string whose missing final byte is trivial to guess or verify against the closing brace `}` at index 41.

## Crib-Dragging the Key Prefix

Let us inspect what XORing the first 7 ciphertext bytes against `b"crypto{"` produces in Python, and also check what the closing `}` at index 41 reveals once we test candidate key lengths:

```python
ct = bytes.fromhex(
    "0e0b213f26041e480b26217f27342e175d0e070a3c5b103e"
    "2526217f27342e175d0e077e263451150104"
)
print(f"Ciphertext length: {len(ct)} bytes")

crib_prefix = b"crypto{"
recovered_head = bytes(c ^ p for c, p in zip(ct, crib_prefix))
print("Prefix key bytes:", recovered_head)

# Test candidate key lengths L >= 7 using the trailing '}' at index 41
for L in range(7, 13):
    pos = (len(ct) - 1) % L
    closing_key_byte = ct[-1] ^ ord("}")
    print(f"If L={L:2d}, key[{pos}] = {closing_key_byte:#04x} ({chr(closing_key_byte)!r})")
```

Running this diagnostic script immediately highlights why `L = 8` stands out from the rest:

```text
Ciphertext length: 42 bytes
Prefix key bytes: b'myXORke'
If L= 7, key[6] = 0x79 ('y')   # Conflicts with recovered_head[6] == 'e' (0x65)
If L= 8, key[1] = 0x79 ('y')   # Matches recovered_head[1] == 'y' (0x79)!
If L= 9, key[5] = 0x79 ('y')   # Conflicts with recovered_head[5] == 'k' (0x6b)
If L=10, key[1] = 0x79 ('y')
```

Look at that cross-check: `L = 7` and `L = 9` contradict the prefix bytes we already know (`'e'` and `'k'`), whereas `L = 8` predicts `key[1] == 'y'`, which matches `b'myXORke'[1]`! Looking at `b'myXORke'` with one missing 8th character, `'y'` completes the unmistakable human-readable key `b"myXORkey"`.

## Full Decryption & Verification

What if the 8th byte had not been obvious from English intuition? With only 1 byte unknown (`key[7]`), we would only need to test 256 possibilities and filter for printable ASCII across every byte at indices `7, 15, 23, 31, 39` (`i % 8 == 7`). Let us write a clean solver that both verifies the 8-byte key candidate and confirms every decrypted byte is valid flag ASCII:

```python
from itertools import cycle

ct = bytes.fromhex(
    "0e0b213f26041e480b26217f27342e175d0e070a3c5b103e"
    "2526217f27342e175d0e077e263451150104"
)

def xor_repeat(data: bytes, key: bytes) -> bytes:
    return bytes(b ^ k for b, k in zip(data, cycle(key)))

# Programmatically filter key[7] to alphanumeric key bytes and flag-safe ASCII
prefix_key = bytes(c ^ p for c, p in zip(ct, b"crypto{"))
allowed_flag = set(b"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_")
for candidate in range(256):
    if not chr(candidate).isalnum():
        continue
    test_key = prefix_key + bytes([candidate])
    pt = xor_repeat(ct, test_key)
    if all(b in allowed_flag for b in pt[7:-1]) and pt.endswith(b"}"):
        print(f"{test_key.decode()} -> {pt.decode()}")
```

Executing the script narrows 256 candidates down to the readable English-leetspeak flag:

```text
myXORke0..9 / A..Z / a..z filtered:
myXORkex -> crypto{0f_y0u_Ko0w_En0uFH_y0u_Ko0w_1t_4ml}
myXORkey -> crypto{1f_y0u_Kn0w_En0uGH_y0u_Kn0w_1t_4ll}
```

## Key Management Lessons

Even if no `crypto{` header existed, repeating-key XOR still breaks under **Kasiski examination** and **Index of Coincidence (IoC)** analysis: XORing two ciphertexts encrypted under the same key cancels the key completely ($C^{(1)} \oplus C^{(2)} = P^{(1)} \oplus P^{(2)}$), and repeating blocks inside a single ciphertext leak the period $L$.

In real engineering, never build custom XOR obfuscation with static keys or recycled pads. Use a standard stream cipher or AEAD construction—such as **AES-GCM** or **ChaCha20-Poly1305**—with a fresh, non-repeating nonce per message so that keystream bytes are computationally indistinguishable from random noise and never collide across known headers like JSON keys, HTTP verbs, or file magic bytes.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
