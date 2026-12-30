---
title: "picoCTF 2024 — Format String 1"
description: "Educational binary analysis walkthrough for picoCTF 2024 Format String 1: inspecting 64-bit stack arguments via format specifiers and decoding little-endian hex strings."
pubDate: "2025-10-04"
slug: "picoctf-2024-format-string-1"
category: "Pwn"
series: "picoctf"
seriesOrder: 5
difficulty: "Intermediate"
tags: ["picoctf", "pwn", "format-string", "gdb", "encoding", "x86-64"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 4
---

# picoCTF 2024 — Format String 1

Halloo **SuiiKawaii** dessu!! In **picoCTF 2024 — Format String 1**, we look at one of the cleanest real-world examples of why passing untrusted user input directly into `printf(buf)` leaks sensitive stack memory!

![Suisei Format String](/assets/images/picoctf/suisei-6.gif)

## Task

> *"Patrick and SpongeBob were really happy with those orders you made for them, but now they're curious about the secret menu."*

You are given `format-string-1.c` and the compiled 64-bit binary. When the program starts, it reads `flag.txt` into a local stack buffer inside `main()`, then prints your input directly via `printf(buf)` instead of `printf("%s", buf)`.

---

## A little bit of Theory

In C, `printf` expects a **format string** as its first argument and reads additional arguments from registers and the stack according to the **System V AMD64 ABI**:

1. Arguments `1..5` (after the format string in `RDI`) come from registers: `RSI`, `RDX`, `RCX`, `R8`, `R9`.
2. Argument `6` and beyond come sequentially off the **64-bit stack** (8 bytes per slot).

If user input is passed as the format string itself:
- Supplying `%p` or `%lx` instructs `printf` to read and print those register/stack slots as hexadecimal numbers.
- Using **positional specifiers** like `%14$p` lets you inspect a specific stack offset directly.
- Because x86-64 is **little-endian**, each 8-byte hex word stores ASCII characters in reversed byte order!

---

## Solution

### 1. Probe stack slots in the lab instance

Send a short sequence of `%p` specifiers separated by dots (or inspect offsets in GDB with a dummy local `flag.txt`):

```text
%14$p.%15$p.%16$p.%17$p.%18$p
```

Looking at the hex output, you'll recognize ASCII bytes for `picoCTF{` right away (`0x7b4654436f636970` — notice `70 69 63 6f 43 54 46 7b` reversed!).

### 2. Decode the little-endian hex words in Python

Once you capture the consecutive 64-bit hex values containing the stack buffer (typically slots `14` through `18`), reverse each 8-byte word from little-endian into ASCII:

```python
# Example leaked 64-bit hex chunks from stack slots 14..18
leaked = [
    "7b4654436f636970",
    # ... add the remaining leaked 64-bit hex words from your session ...
]

decoded = b""
for word in leaked:
    raw = bytes.fromhex(word.rjust(16, "0"))
    decoded += raw[::-1]  # Convert little-endian bytes to readable ASCII

print(decoded.decode("utf-8", errors="ignore"))
```

Running the decoder cleanly reconstructs the entire `picoCTF{...}` string!

---

## Troubleshooting & Defense

- **Seeing `(nil)` or weird addresses?** Skip slots that point to code/stack addresses (`0x7fff...`, `0x55...`) and look for printable ASCII hex ranges (`0x20`–`0x7e`).
- **Missing the leading zero byte?** Use `.rjust(16, "0")` or strip trailing `0x00` null bytes before decoding so `bytes.fromhex()` doesn't complain about odd-length strings.
- **How to fix this bug permanently:**
  - Always pass a constant format string: `printf("%s", buf);` or use `puts(buf);`.
  - Enable compiler warnings (`-Wformat -Wformat-security -Werror=format-security`) so GCC/Clang refuses to compile unsafe `printf(buf)` calls!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
