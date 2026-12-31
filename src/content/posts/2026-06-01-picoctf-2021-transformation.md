---
title: "picoCTF 2021 — Transformation"
description: "Reverse engineering walkthrough for picoCTF 2021 Transformation: inverting a UTF-16 two-byte bit-packing Python one-liner."
pubDate: "2026-08-08"
slug: "picoctf-2021-transformation"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 22
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "encoding", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 4
---

# picoCTF 2021 — Transformation

Halloo **SuiiKawaii** dessu!! Every reverse engineer eventually runs into a mysterious file full of Chinese characters that turns out not to be an internationalized message at all—just ASCII bytes packed two-at-a-time into 16-bit Unicode code points! **picoCTF 2021 — Transformation** is one of the cleanest introductions to bit-level encoding analysis you will ever solve.

![Suisei](/assets/images/picoctf/suisei-1.gif)

---

## Challenge Context & Initial Recon

The challenge provides two artifacts: a small UTF-8 file named `enc` and the exact Python one-liner that produced it:

```python
"".join([chr((ord(flag[i]) << 8) + ord(flag[i + 1])) for i in range(0, len(flag), 2)])
```

Inspecting `enc` in the terminal immediately reveals a string of CJK ideographs (`灩捯䍔䙻...`), and checking its byte length versus character count tells an interesting story:

```bash
$ cat enc
灩捯䍔䙻...
$ wc -m enc && wc -c enc
19 enc
57 enc
```

Each character in `enc` takes **3 bytes** in UTF-8 (`19 × 3 = 57`), because every resulting code point falls inside the Unicode Basic Multilingual Plane range `U+0800..U+FFFF`—specifically the CJK Unified Ideographs block (`U+4E00..U+9FFF`). Why did ASCII text land right in the middle of CJK? Because printable ASCII bytes sit between `0x20` and `0x7E`, so packing two ASCII bytes `(hi << 8) + lo` yields values from `0x2020` up to `0x7E7E`—most of which map directly onto CJK glyphs!

---

## Bit-Level Mechanics of Two-Byte Packing

Let's trace the very first character of `enc`, `灩`, down to its bits:

1. `ord('灩')` in Python equals `28777`, or `0x7069` in hexadecimal.
2. In binary, `0x7069` is `01110000 01101001`.
3. Under the encoder `(ord(flag[i]) << 8) + ord(flag[i + 1])`:
   - `flag[0]` was shifted left by 8 bits (`<< 8`) into the **high byte** (`0x70` = `112` = `'p'`).
   - `flag[1]` sits untouched in the **low byte** (`0x69` = `105` = `'i'`).

Repeat that on the second character `捯` (`0x636F`): high byte `0x63` (`'c'`), low byte `0x6F` (`'o'`). Followed by `䍔` (`0x4354` → `'CT'`) and `䙻` (`0x467B` → `'F{'`). We can literally read `"picoCTF{"` straight off the first four glyphs in hex!

---

## Inverting the Transform Two Ways

Because no bits are lost or XOR-folded—provided every character of `flag` is standard 8-bit ASCII (`0..255`)—the packing is 100% lossless and trivial to invert.

### Approach 1: Explicit Bitwise Unpacking

Shifting right by 8 bits (`>> 8`) recovers the upper byte, and masking with `0xFF` (`& 0xFF`) isolates the lower 8 bits:

```python
with open("enc", "r", encoding="utf-8") as f:
    enc = f.read().strip()

recovered = []
for ch in enc:
    codepoint = ord(ch)
    hi = (codepoint >> 8) & 0xFF
    lo = codepoint & 0xFF
    print(f"{ch} -> U+{codepoint:04X} -> {chr(hi)!r}, {chr(lo)!r}")
    recovered.append(chr(hi) + chr(lo))

print("\nFlag:", "".join(recovered))
```

Running that loop against the opening prefix prints the exact byte split step-by-step:

```text
灩 -> U+7069 -> 'p', 'i'
捯 -> U+636F -> 'c', 'o'
䍔 -> U+4354 -> 'C', 'T'
䙻 -> U+467B -> 'F', '{'
```

### Approach 2: Big-Endian UTF-16 Equivalence

Wait—what *is* a sequence of 16-bit big-endian code units `(hi << 8) | lo`? That is literally **UTF-16 Big Endian (`utf-16-be`)**! Re-encoding the `enc` string from UTF-8 into `utf-16-be` writes out the raw high byte followed by the raw low byte for every code point in order, letting you decode the result directly as ASCII:

```python
with open("enc", "r", encoding="utf-8") as f:
    enc = f.read().strip()

# Equivalent one-liner using Python's built-in codec
flag = enc.encode("utf-16-be").decode("ascii")
print(flag)
```

---

## Edge Cases & Engineering Takeaways

- **Odd-length input hazard:** Notice the original encoder uses `range(0, len(flag), 2)` and accesses `flag[i + 1]`, which assumes `len(flag)` is even (otherwise Python raises `IndexError`). In real protocol parsers, packing odd-length byte arrays into 16-bit words requires explicit length framing or zero-padding handling.
- **Surrogate-pair & BOM traps:** If arbitrary binary bytes (`0xD8..0xDF`) ever landed in the high byte, `chr()` would create lone UTF-16 surrogates that crash strict UTF-8 encoders (`UnicodeEncodeError`). And in real systems, always specify `utf-16-be` or `utf-16-le` explicitly rather than `utf-16`, which prepends a Byte Order Mark (`0xFEFF`).
- **Triage habit:** Whenever an unfamiliar text blob displays unexpected CJK glyphs whose UTF-8 byte count is `3×` its character count, test `.encode("utf-16-be")` right away—two-byte ASCII packing is a classic CTF and obfuscation trope.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
