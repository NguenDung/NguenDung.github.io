---
title: "picoCTF 2024 — Interencdec"
description: "Cryptography walkthrough for picoCTF 2024 Interencdec: peeling back double Base64 layers and brute-forcing the final Caesar rotation cipher in Python."
pubDate: "2025-12-10"
slug: "picoctf-2024-interencdec"
category: "Crypto"
series: "picoctf"
seriesOrder: 14
difficulty: "Beginner"
tags: ["picoctf", "crypto", "encoding", "classical-cipher", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2024 — Interencdec

Halloo **SuiiKawaii** dessu!! Time to peel a crypto onion! In **picoCTF 2024 — Interencdec**, a single file wraps the flag inside **three consecutive encoding/cipher layers** — perfect for practicing quick Python decoding pipelines!

![Suisei Crypto Onion](/assets/images/crypto/sui.gif)

## Task

> *"Can you get the real meaning from this file?"*

You download **`enc_flag`**, which contains a single Base64-looking string ending in `==`.

---

## A little bit of Theory

CTF warm-up challenges often chain **encoding** (Base64, Hex) with **classical substitution ciphers** (Caesar / ROT-N):
- Spotting `=` padding and `[A-Za-z0-9+/]` signals **Base64**.
- Spotting `b'...'` after decoding means a Python bytes literal was itself Base64-encoded a second time!
- Spotting a `{...}` structure with shifted letters like `wpjvJAM{...}` signals a **Caesar rotation cipher** (since `w→p`, `p→i`, `j→c`, `v→o` is a constant shift of **-7 / +19**!).

---

## Solution

### 1. Peel Layer 1 (Base64)

```bash
cat enc_flag
# YidkM0JxZGtwQlRYdHFhR3g2YUhsZmF6TnFlVGwzWVROclh6ZzVNR3N5TXpjNWZRPT0nCg==

base64 -d enc_flag
# b'd3BqdkpBTXtqaGx6aHlfazNqeTl3YTNrXzg5MGsyMzc5fQ=='
```

Notice the inner string inside `b'...'` is **another** Base64 string!

### 2. Peel Layer 2 (Inner Base64)

```bash
echo "d3BqdkpBTXtqaGx6aHlfazNqeTl3YTNrXzg5MGsyMzc5fQ==" | base64 -d
# wpjvJAM{jhlzhy_k3jy9wa3k_890k2379}
```

Look at the prefix `wpjvJAM{...}` — same length and casing as `picoCTF{...}`!

### 3. Peel Layer 3 (Caesar Shift in Python)

Check the shift: `'w' (22) - 'p' (15) = 7`, so shifting every letter backward by 7 (or forward by `26 - 7 = 19`) recovers the plaintext cleanly:

```python
import base64

def caesar(text, shift):
    out = []
    for ch in text:
        if 'a' <= ch <= 'z':
            out.append(chr((ord(ch) - ord('a') + shift) % 26 + ord('a')))
        elif 'A' <= ch <= 'Z':
            out.append(chr((ord(ch) - ord('A') + shift) % 26 + ord('A')))
        else:
            out.append(ch)
    return "".join(out)

with open("enc_flag", "r") as f:
    layer1 = base64.b64decode(f.read().strip()).decode().strip()

# Strip Python b'...' wrapper
inner_b64 = layer1[2:-1]
layer2 = base64.b64decode(inner_b64).decode()

# Try all 26 rotations and print the one matching picoCTF{
for s in range(26):
    cand = caesar(layer2, s)
    if cand.startswith("picoCTF{"):
        print(f"[shift={s}] {cand}")
```

Running `python3 solve.py` prints the clean flag instantaneously!

---

## Troubleshooting & Defense

- **`base64: invalid input`?** Strip whitespace/newlines and make sure you didn't include the `b'` and trailing `'` quote characters when decoding Layer 2.
- **Takeaway:** Chaining Base64 and Caesar shifts provides **zero cryptographic confidentiality** — any analyst peels all layers in seconds.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
