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
readingTime: 6
---

Bitwise bugs rarely announce themselves with a crash. In Python, `0b10110100 << 1` quietly expands into a 9-bit integer (`0b101101000`) instead of wrapping at 8 bits; in C, right-shifting a signed `int8_t` with its top bit set triggers implementation-defined sign extension instead of shifting in a zero. **picoCTF 2024 — Binhexa** turns those exact mechanics into a timed netcat drill across binary arithmetic, bit masks, shifts, and hexadecimal nibbles—the same primitives behind packet flag parsing, Unix permission masks, and symmetric cipher round functions.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## Inside the 8-Bit Register Model

Connecting to the Binhexa service drops two 8-bit binary values—**Binary Number 1** (`A`) and **Binary Number 2** (`B`)—and walks through six sequential operations before asking for the final result in hexadecimal. Every step operates on an **unsigned 8-bit register** (`0x00` through `0xFF`, decimal `0`–`255`), meaning any bit pushed past bit 7 or carry above `255` is discarded modulo `256` (`& 0xFF`).

```text
  Bit index:     7    6    5    4  │  3    2    1    0
  Weight:      128   64   32   16  │  8    4    2    1
              ┌────┬────┬────┬────┐│┌────┬────┬────┬────┐
  Register A: │  1 │  0 │  1 │  1 │││  0 │  1 │  0 │  0 │  = 0xB4 (180)
              └────┴────┴────┴────┘│└────┴────┴────┴────┘
                ▲   upper nibble   │   lower nibble   ▲
               MSB (bit 7)         │                 LSB (bit 0)
```

Splitting an 8-bit byte down the middle into two 4-bit **nibbles** (`8-4-2-1` weights) eliminates decimal conversion entirely:

- `1011` = `8 + 0 + 2 + 1 = 11` → `B`
- `0100` = `0 + 4 + 0 + 0 = 4` → `4`
- Together: `0xB4`.

Let's trace the full operation set on `A = 10110100` (`0xB4`) and `B = 01101001` (`0x69`):

- **Bitwise AND (`A & B`):** Preserves `1` only where both operands have `1`, isolating shared flags (`0010 0000`, `0x20`). Real code uses `&` with a mask like `flags & 0x0F` to extract lower bits without branching.
- **Bitwise OR (`A | B`):** Sets bit `i` if either operand has bit `i` set (`1111 1101`, `0xFD`), commonly used to enable feature or permission bits.
- **Bitwise XOR (`A ^ B`):** Outputs `1` when bits differ (`1101 1101`, `0xDD`). Because `(X ^ K) ^ K == X`, XOR is self-inverting and forms the mixing backbone of stream ciphers and CBC chaining.
- **Logical Left Shift (`(A << k) & 0xFF`):** Multiplies by $2^k \pmod{256}$, shifting zeros in at the LSB and dropping overflow bits off the MSB. Here `(0xB4 << 1) & 0xFF = 0x68` (`0110 1000`).
- **Logical Right Shift (`B >> k`):** Divides an unsigned byte by $2^k$ (floor), shifting zeros in at bit 7. For `0x69 >> 1`, the result is `0011 0100` (`0x34`, decimal `52`).
- **Truncated Addition & Multiplication (`(A + B) & 0xFF`, `(A * B) & 0xFF`):** Wraps modulo `256`, matching hardware 8-bit `ADD`/`MUL` instructions where carry lands in the CPU carry flag (`CF`) rather than widening the destination register.

Two's complement subtraction works identically inside an ALU without separate subtractor circuits: computing `(A - B) & 0xFF` is bit-for-bit equivalent to `(A + (~B + 1)) & 0xFF`. That is also why the byte `0xFF` means `255` when interpreted as an unsigned `uint8_t`, yet represents `-1` when read as a signed `int8_t`—the bit pattern never changes, only the type contract placed on bit 7.

In real engineering work, those exact 8-bit and 16-bit mask boundaries show up everywhere: unpacking TCP header flags (`SYN | ACK`), stripping default permission bits with a Unix umask (`0755 & ~umask`), or decoding compact binary telemetry fields. Whenever a parser truncates a wider integer down to a byte (`& 0xFF`) before checking a buffer length, an attacker who supplies `0x100` (256) can slip past a zero-check (`len & 0xFF == 0`) while still triggering a 256-byte allocation downstream.

---

## Automating Fixed-Width Checks in Python (and Avoiding Arbitrary-Precision Traps)

Unlike C registers, Python `int` objects grow dynamically and represent negative numbers with an infinite virtual string of leading `1`s in two's complement. That causes two classic bugs when scripting bitwise solvers:

1. **Missing `& 0xFF` after left shifts or addition:** `0b10110100 << 1` evaluates to `0b101101000` (9 bits, `360`), not `0b01101000` (`104`).
2. **Unmasked bitwise NOT (`~`):** In Python, `~0b10110100` returns `-181`, not `0b01001011` (`75`). You must write `(~a) & 0xFF` (or `a ^ 0xFF`) to invert within 8 bits.

The helper below enforces an explicit 8-bit mask on every operation and handles `n`-bit formatting cleanly:

```python
MASK8 = 0xFF

def eval_8bit(a_bin: str, b_bin: str, shift_a: int = 1, shift_b: int = 1) -> dict[str, str]:
    a = int(a_bin, 2) & MASK8
    b = int(b_bin, 2) & MASK8

    ops = {
        "and": a & b,
        "or": a | b,
        "xor": a ^ b,
        "not_a": (~a) & MASK8,
        "shl_a": (a << shift_a) & MASK8,
        "shr_b": (b >> shift_b) & MASK8,
        "add": (a + b) & MASK8,
        "mul": (a * b) & MASK8,
    }
    results = {name: f"{val:08b}" for name, val in ops.items()}
    results["last_hex"] = f"{ops['add']:02x}"
    return results

if __name__ == "__main__":
    for op, val in eval_8bit("10110100", "01101001").items():
        print(f"{op:8s}: {val}")
```

Verify the output directly from the terminal, or do quick ad-hoc nibble math with a one-liner:

```bash
$ python3 binhexa_check.py
and     : 00100000
or      : 11111101
xor     : 11011101
not_a   : 01001011
shl_a   : 01101000
shr_b   : 00110100
add     : 00011101
mul     : 11110100
last_hex: 1d

$ python3 -c "a, b = 0b10110100, 0b01101001; print(f'{(a ^ b):08b} -> 0x{(a ^ b):02x}')"
11011101 -> 0xdd
```

---

## C Undefined Behavior, Signedness, and Compiler Diagnostics

In systems code, getting bit width or signedness slightly wrong turns routine mask logic into security vulnerabilities—especially in network parsers and length checks.

```c
#include <stdint.h>
#include <stdio.h>

int main(void) {
    int8_t  signed_byte   = (int8_t)0x80; // -128 in two's complement
    uint8_t unsigned_byte = 0x80;         // +128

    // Right-shifting a negative signed integer is implementation-defined (arithmetic shift: 0xC0)
    printf("signed >> 1   = 0x%02x\n", (uint8_t)(signed_byte >> 1));
    printf("unsigned >> 1 = 0x%02x\n", (uint8_t)(unsigned_byte >> 1));

    // Subtle C trap: ~unsigned_byte promotes uint8_t to signed int before bitwise NOT!
    uint32_t widened = ~unsigned_byte;    // 0xFFFFFF7F, NOT 0x0000007F
    printf("promoted ~0x80 = 0x%08x\n", widened);
    return 0;
}
```

Three rules save hours of debugging in C/C++:

1. **Integer promotion happens before unary `~` and shifts:** A `uint8_t` operand is promoted to signed `int` (typically 32-bit) before `~` or `<<` executes. Cast or mask explicitly (`(uint8_t)~unsigned_byte`) so upper bits do not unexpectedly become `1`s.
2. **Never shift negative values or shift by `>= width`:** Left-shifting a negative value or shifting a 32-bit integer by `32` is **undefined behavior** in C11/C17, allowing optimizing compilers to eliminate subsequent bounds checks.
3. **Compile with sanitizers during testing:** Running `gcc -Wall -Wextra -Wsign-conversion -fsanitize=undefined` catches out-of-range shifts and signed overflows at runtime before they reach production.

When auditing binary protocols or verifying Python solvers against wire-format bytes, `struct.pack('>B', val)` and `struct.unpack` give you an explicit width check that fails loudly if a value overflows `0..255`, preventing silent 9-bit drift before data ever hits a socket.

---

## Defensive Checklist for Bitwise Code

- **Use explicitly unsigned fixed-width types** (`uint8_t`, `uint16_t`, `uint32_t`, `uint64_t` in C/C++; `u8`–`u64` with `wrapping_*` or `checked_*` methods in Rust) for all masks, bitfields, and rotations.
- **Mask outputs at register boundaries** (`& 0xFF`, `& 0xFFFFFFFF`) whenever emulating fixed-width hardware or protocol formats in Python, JavaScript, or arbitrary-precision languages.
- **Enable UBSan (`-fsanitize=undefined`) and strict warnings** (`-Wshift-overflow=2 -Wsign-conversion`) in CI builds for C/C++ parsers and crypto implementations.
- **Never roll custom bit-packing without boundary tests** covering `0x00`, `0x7F`, `0x80`, `0xFF`, shift-by-0, and shift-by-`width - 1`.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/re/sui.gif)
