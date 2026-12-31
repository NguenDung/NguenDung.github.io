---
title: "picoCTF 2024 — Binhexa: Binary, Hexadecimal & Bitwise Mask Mastery"
description: "Mastering bit shifts, AND/OR/XOR masks, and two’s complement representation — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-10-17"
slug: "picoctf-2024-binhexa-bitwise-operations-drill"
category: "Crypto"
series: "picoctf"
seriesOrder: 56
difficulty: "Beginner"
tags: ["picoctf", "crypto", "encoding", "x86-64"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 💙✨ **picoCTF 2024 — Binhexa** is a fast-paced interactive drill on 8-bit binary arithmetic, bitwise masks, bit shifts, and hexadecimal conversion. These primitives underpin everything from stream ciphers and S-boxes to Unix permission masks and network protocol flags.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Challenge Mechanics & 8-Bit Rules

Connecting to the netcat endpoint presents two 8-bit binary operands—labeled **Binary Number 1** (`A`) and **Binary Number 2** (`B`)—and asks six sequential questions covering operations such as:

- Bitwise **AND** (`A & B`): outputs `1` only where both bits are `1` (used to isolate or clear bits).
- Bitwise **OR** (`A | B`): outputs `1` if either bit is `1` (used to set flags).
- Bitwise **XOR** (`A ^ B`): outputs `1` when the two bits differ (the reversible mixing primitive in symmetric ciphers and one-time pads).
- **Left Shift** (`<< k`) and **Right Shift** (`>> k`): shifts bits by `k` positions within an unsigned 8-bit register (`& 0xFF`).
- **Addition** (`A + B`) and **Multiplication** (`A * B`), truncated to the 8-bit unsigned range (`0..255`) when requested by the prompt.
- **Final Hexadecimal Conversion**: expressing the final binary answer as two hex nibbles.

Let's walk a concrete 8-bit example by hand: suppose `A = 10110100` (`0xB4`, decimal `180`) and `B = 01101001` (`0x69`, decimal `105`).

```text
  A = 1011 0100  (0xB4)
  B = 0110 1001  (0x69)
-----------------------
A & B = 0010 0000  (0x20)
A | B = 1111 1101  (0xFD)
A ^ B = 1101 1101  (0xDD)
A << 1 (8-bit) = (10110100 << 1) & 11111111 = 0110 1000 (0x68)
B >> 1 (8-bit) = 0011 0100 (0x34)
```

To convert any 8-bit binary value straight to hex without intermediate decimal math, split it into two 4-bit nibbles (`8 4 2 1` positional weights): `1101` equals `8 + 4 + 1 = 13 = D`, so `1101 1101` translates to `0xDD` immediately.

---

## Reproducible Solver & Practice Script in Python

Python integers have arbitrary precision, meaning `0b10110100 << 1` evaluates to `0b101101000` (9 bits) unless you explicitly mask with `& 0xFF`. That single oversight is the #1 bug when automating 8-bit bitwise drills or emulating CPU registers:

```python
def eval_8bit(a_bin: str, b_bin: str, shift_a: int = 1, shift_b: int = 1) -> dict[str, str]:
    a = int(a_bin, 2) & 0xFF
    b = int(b_bin, 2) & 0xFF

    ops = {
        "and": a & b,
        "or": a | b,
        "xor": a ^ b,
        "shl_a": (a << shift_a) & 0xFF,
        "shr_b": (b >> shift_b) & 0xFF,
        "add": (a + b) & 0xFF,
    }
    results = {name: f"{val:08b}" for name, val in ops.items()}
    results["last_hex"] = f"{ops['add']:02x}"
    return results

if __name__ == "__main__":
    out = eval_8bit("10110100", "01101001")
    for k, v in out.items():
        print(f"{k:8s}: {v}")
```

Running the helper script produces deterministic 8-bit strings ready for rapid verification:

```bash
$ python3 binhexa_check.py
and     : 00100000
or      : 11111101
xor     : 11011101
shl_a   : 01101000
shr_b   : 00110100
add     : 00011101
last_hex: 1d
```

---

## Signed vs. Unsigned Pitfalls in Systems Code

In C and low-level reverse engineering, bitwise operations carry subtle traps that lead directly to security vulnerabilities when bit width or signedness is neglected—especially with two's complement representation, where the most significant bit doubles as the sign bit (`-128` in `int8_t`):

```c
#include <stdint.h>
#include <stdio.h>

int main(void) {
    int8_t  signed_byte   = (int8_t)0x80;  // -128 in two's complement
    uint8_t unsigned_byte = 0x80;          // +128

    // Arithmetic right shift sign-extends bit 7 on signed types (implementation-defined in C)
    printf("signed >> 1   = 0x%02x\n", (uint8_t)(signed_byte >> 1));   // 0xC0
    printf("unsigned >> 1 = 0x%02x\n", (uint8_t)(unsigned_byte >> 1)); // 0x40
    return 0;
}
```

Shifting a negative signed integer or shifting by `>= bit_width` invokes **undefined behavior** in C (`UBSan` flags it immediately). Always perform bit-masking, bit-rotations, and protocol header unpacking on explicitly unsigned fixed-width types (`uint8_t`, `uint32_t`, `uint64_t`), and remember that `~0` flips *all* bits including the sign bit.

---

## Key Takeaways

- **Group binary in 4-bit nibbles** (`0000`–`1111` ↔ `0`–`F`) to translate between binary and hex in seconds.
- **Always apply explicit bit-width masks (`& 0xFF`)** when emulating fixed-width registers in Python or high-level languages.
- **Use unsigned types (`uint8_t`–`uint64_t`)** in C/C++ whenever performing shifts, rotations, or bitfield extraction.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
