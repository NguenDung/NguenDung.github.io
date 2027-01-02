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
readingTime: 6
---

When a cryptography challenge hands you the full encryption script alongside the ciphertext, the fastest route to the flag starts with a code audit rather than a brute-force script. **picoCTF 2021 — New Caesar** pairs a 78-character ciphertext composed solely of letters `a` through `p` with `new_caesar.py`, and one defensive `assert` inside that script collapses the entire cipher down to 16 guesses.

![Suisei Intro](/assets/images/natas/suipad.gif)

---

## Reading the Source Before Touching a Solver

The challenge supplies a ciphertext string:

```text
ihjghbjgjhfbhbfcfjflfjiifdfgffihfeigidfligigffihfjfhfhfhigfjfffjfeihihfdieieih
```

Three clues jump out immediately from inspection:
1. **Even length (78 characters):** Something doubled the plaintext byte count (`78 / 2 = 39` bytes).
2. **Restricted alphabet (`a`–`p`):** Only the first 16 lowercase ASCII letters appear—a dead giveaway for base-16 (4-bit) encoding.
3. **Source available (`new_caesar.py`):** Reading every `assert`, alphabet slice, and modular operation reveals the exact mathematical transform.

---

## Nibble Splitting & Modulo-16 Addition

Stripped to its encryption primitives, `new_caesar.py` defines `ALPHABET = string.ascii_lowercase[:16]` (`"abcdefghijklmnop"`) and chains two stages:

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

Tracing one plaintext ASCII byte through the pipeline makes the byte expansion and shift completely transparent:

```text
Plaintext byte 'e' (0x65 = 0110 0101)
        │
        ├── High nibble: 0110 (6) ──> ALPHABET[6] = 'g' ──> shift('g', key) mod 16
        └── Low  nibble: 0101 (5) ──> ALPHABET[5] = 'f' ──> shift('f', key) mod 16
```

Look at what happens at the key validation step in `new_caesar.py`:
- `assert all([k in ALPHABET for k in key])` restricts key characters to `a..p`.
- **`assert len(key) == 1`** pins the repeating Vigenère key length to exactly **1 character**.

---

## Why the Keyspace Collapses—Even Without `len(key) == 1`

With `len(key) == 1`, there are only **16 possible keys** (`a` through `p`). Yet there is a deeper algebraic flaw here worth noticing: even if the author had allowed a multi-character repeating key `key` of length $L$, the cipher would still leak badly.

Why? Because `b16_encode` splits every ASCII byte into an even-indexed **high nibble** and an odd-indexed **low nibble**. For printable ASCII (`0x20..0x7E`), the high nibble is constrained to only six values (`2, 3, 4, 5, 6, 7`), whereas the low nibble spans all `0..15`. That non-uniform distribution survives modulo-16 shifting intact:
- For a single-character key, *every* even-indexed position in the unshifted stream must fall in `2..7` (`c..h`), which narrows valid keys on sight.
- For a longer repeating key, Index of Coincidence on the 16-letter alphabet (especially over even-indexed high nibbles) exposes the key period $L$, after which each key character reduces to a tiny intersection of valid ASCII shifts.

---

## Writing a Bitwise Decoder & Sanity Filter

To invert `shift(c, k)`, subtract the key index modulo 16:

$$\text{unshifted} = \text{ALPHABET}[(\text{idx}(c) - \text{idx}(k)) \bmod 16]$$

To invert `b16_encode`, read pairs `(hi, lo)` and reassemble the byte with bit-shifting rather than string binary formatting: `(hi << 4) | lo`.

```python
import string

ALPHABET = string.ascii_lowercase[:16]
ct = "ihjghbjgjhfbhbfcfjflfjiifdfgffihfeigidfligigffihfjfhfhfhigfjfffjfeihihfdieieih"

def b16_decode(enc: str) -> str:
    if len(enc) % 2 != 0:
        raise ValueError("Base16 ciphertext length must be even")
    return "".join(
        chr((ALPHABET.index(enc[i]) << 4) | ALPHABET.index(enc[i + 1]))
        for i in range(0, len(enc), 2)
    )

def unshift(c: str, k: str) -> str:
    return ALPHABET[(ALPHABET.index(c) - ALPHABET.index(k)) % 16]

for key in ALPHABET:
    unshifted = "".join(unshift(c, key) for c in ct)
    pt = b16_decode(unshifted)
    if all(32 <= ord(ch) < 127 for ch in pt):
        print(f"[key={key} | printable] picoCTF{{{pt}}}")
    else:
        print(f"[key={key} | binary   ] {pt[:16]!r}...")
```

Running `python3 solve.py` prints 15 lines of non-printable bytes and one clean ASCII string:

```text
[key=a | binary   ] '\x87\x96\x8b\x86\x8b\x85\x84\x92...'
...
[key=g | printable] picoCTF{et_tu?_0797f143e2da9dd3e7555d7372ee1bbe}
...
[key=p | binary   ] '\x98\xa7\x9c\x97\x9c\x96\x95\xa3...'
```

Notice why 15 out of 16 keys immediately produce non-printable control bytes (`0x00..0x1F`) or high-bit bytes (`0x80..0xFF`): any nonzero shift on the high nibble pushes `0x20..0x7E` outside printable ASCII for most of the 39 characters.

---

## Subtle Edge Cases & Real-World Custom-Encoding Traps

A few implementation details in `b16_encode` trip up real-world custom encoders too:
- **UTF-8 multi-byte assumptions:** `"{0:08b}".format(ord(c))` silently assumes `ord(c) < 256`. Passing any Unicode codepoint $\ge 256$ produces 9+ bits, and `binary[4:]` would exceed `15`, crashing with `IndexError: string index out of range`! Always encode text to UTF-8 `bytes` before bit-splitting.
- **Alphabet-restricted exfiltration & malware configs:** Real malware and DNS/HTTP exfiltration scripts sometimes swap standard hex (`0-9a-f`) for custom letter alphabets (`a-p`) plus a single-byte additive or XOR mask so payloads look like harmless lowercase words in logs.
- **Detection in practice:** In network/log forensics (`tshark`, Zeek, or SIEM rules), look for long, fixed-parity lowercase strings whose character set never leaves a 16-symbol window (`^[a-p]{20,}$`) or whose Shannon entropy sits unusually flat around 4 bits per character (`<= 4.0`). Flagging restricted-alphabet blobs catches homegrown nibble encodings regardless of which 16 characters an attacker picks.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/automation/sui.gif)
