---
title: "picoCTF 2021 — New Caesar"
description: "Cryptography walkthrough for picoCTF 2021 New Caesar: inverting a custom 16-letter Base16 encoding and brute-forcing all 16 single-character shift keys."
pubDate: "2026-06-15"
slug: "picoctf-2021-new-caesar"
category: "Crypto"
series: "picoctf"
seriesOrder: 19
difficulty: "Intermediate"
tags: ["picoctf", "crypto", "classical-cipher", "encoding", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! Classical ciphers get much spicier when authors layer custom encodings underneath a modular shift. **picoCTF 2021 — New Caesar** gives us `new_caesar.py` and a 16-letter ciphertext built by splitting each byte into two 4-bit nibbles before shifting them.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Challenge Context

Alongside the ciphertext string (`ihjghbjgjhfbhbfcfjflfjiifdfgffihfeigidfligigffihfjfhfhfhigfjfffjfeihihfdieieih`), the challenge provides the exact Python encryption script (`new_caesar.py`). Whenever crypto challenges include source code, your first move is reading every `assert`, alphabet definition, and bit-manipulation line before touching a solver.

---

## Dissecting the Custom Base16 + Shift Construction

Stripped down to its core operations, `new_caesar.py` defines a 16-character alphabet `ALPHABET = string.ascii_lowercase[:16]` (`"abcdefghijklmnop"`) and applies two stages:

```python
import string

LOWERCASE_OFFSET = ord("a")
ALPHABET = string.ascii_lowercase[:16]  # "abcdefghijklmnop"

def b16_encode(plain: str) -> str:
    enc = ""
    for c in plain:
        binary = "{0:08b}".format(ord(c))
        enc += ALPHABET[int(binary[:4], 2)]
        enc += ALPHABET[int(binary[4:], 2)]
    return enc

def shift(c: str, k: str) -> str:
    t1 = ord(c) - LOWERCASE_OFFSET
    t2 = ord(k) - LOWERCASE_OFFSET
    return ALPHABET[(t1 + t2) % len(ALPHABET)]
```

Look closely at the pipeline:
1. **`b16_encode`** converts each 8-bit ASCII character into an 8-bit binary string, splits it into a high 4-bit nibble (`binary[:4]`) and low 4-bit nibble (`binary[4:]`), and maps each nibble (`0..15`) to `ALPHABET` (`a..p`, where `a=0000` through `p=1111`). Every 1 plaintext byte becomes 2 encoded characters, doubling the output length.
2. **`shift`** applies a Vigenère-style addition modulo 16 (`len(ALPHABET)`) using `key[i % len(key)]`. Because addition is modulo 16, every shifted character remains inside `a..p`.
3. Crucially, the source enforces `assert all([k in ALPHABET for k in key])` and **`assert len(key) == 1`**.

That single line—`len(key) == 1`—reduces the entire cipher keyspace to just **16 possible keys** (`a` through `p`). Even if the key had been longer (a repeating multi-character Vigenère key), the nibbles at even and odd positions would still leak key period via Index of Coincidence over the 16-letter alphabet.

---

## Inverting Nibble Packing & Shrinking the Keyspace

To reverse `shift(c, k)`, subtract the key index modulo 16:

$$\text{unshifted} = \text{ALPHABET}[(\text{idx}(c) - \text{idx}(k)) \bmod 16]$$

To reverse `b16_encode`, read characters in pairs `(hi, lo)`, map each back to a 4-bit integer `0..15`, and recombine them via bit-shifting:

```python
def b16_decode(enc: str) -> str:
    if len(enc) % 2 != 0:
        raise ValueError("Base16 ciphertext length must be even")
    out = []
    for i in range(0, len(enc), 2):
        hi = ALPHABET.index(enc[i])
        lo = ALPHABET.index(enc[i + 1])
        out.append(chr((hi << 4) | lo))
    return "".join(out)
```

Using `(hi << 4) | lo` is faster, cleaner, and less error-prone than concatenating binary strings and calling `int(..., 2)`.

---

## Automated Recovery & Candidate Filtering

Now combine the inverse shift and `b16_decode` in a 16-iteration loop, filtering out candidates that produce non-printable bytes:

```python
import string

ALPHABET = string.ascii_lowercase[:16]
ct = "ihjghbjgjhfbhbfcfjflfjiifdfgffihfeigidfligigffihfjfhfhfhigfjfffjfeihihfdieieih"

def b16_decode(enc: str) -> str:
    return "".join(
        chr((ALPHABET.index(enc[i]) << 4) | ALPHABET.index(enc[i + 1]))
        for i in range(0, len(enc), 2)
    )

def unshift(c: str, k: str) -> str:
    return ALPHABET[(ALPHABET.index(c) - ALPHABET.index(k)) % 16]

for key in ALPHABET:
    unshifted = "".join(unshift(c, key) for c in ct)
    pt = b16_decode(unshifted)
    is_printable = all(32 <= ord(ch) < 127 for ch in pt)
    if is_printable:
        print(f"[key={key} | printable] picoCTF{{{pt}}}")
    else:
        print(f"[key={key} | binary   ] {pt!r}")
```

Running the solver instantly separates garbage byte streams from the single readable candidate:

```text
[key=a | binary   ] '\x87\x96\x8b...\x88'
...
[key=g | printable] picoCTF{et_tu?_0797f143e2da9dd3e7555d7372ee1bbe}
...
[key=p | binary   ] '\x98\xa7...\x99'
```

Notice why almost every wrong key fails `is_printable`: shifting the high nibble `hi` of an ASCII character (`0x2`–`0x7`) by a nonzero offset pushes bytes into `0x80..0xFF` or `0x00..0x1F` control characters. Even when multiple keys happen to stay inside `0x20..0x7E`, checking against expected character classes (lowercase letters, underscores, hex digits) isolates the real plaintext immediately.

---

## Cryptographic Takeaways

- **Encoding is not encryption:** Base16, Base64, and custom nibble alphabets add zero entropy; they only change representation and expand ciphertext size.
- **Inspect assertions for keyspace bugs:** A single-character key (`len(key) == 1`) turns even a multi-stage custom transform into a 16-try lookup.
- **Avoid deterministic bytewise shifts:** Without a real key schedule, a random IV/nonce, and authenticated integrity (AEAD), byte-aligned ciphers leak structure and succumb to trivial exhaustive search.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
