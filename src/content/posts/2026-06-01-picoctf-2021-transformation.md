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
readingTime: 5
---

# picoCTF 2021 — Transformation

Open `enc` from **picoCTF 2021 — Transformation** in a terminal and you are greeted by nineteen CJK ideographs (`灩捯䍔䙻...`). Yet running `wc -m` alongside `wc -c` immediately exposes something suspicious: 19 Unicode characters occupying exactly 57 bytes on disk. A clean `3:1` byte-to-character ratio means every code point in the file sits in the UTF-8 3-byte band (`U+0800..U+FFFF`), and when you pair that with the supplied Python encoder, the trick clicks into place.

![Suisei](/assets/images/maze/suipad.gif)

---

## Why ASCII Collides With CJK Ideographs

The challenge hands us `enc` together with the exact one-liner used to build it:

```python
"".join([chr((ord(flag[i]) << 8) + ord(flag[i + 1])) for i in range(0, len(flag), 2)])
```

Checking the file metrics and raw UTF-8 wire bytes with `file` and `xxd` shows what actually landed on disk:

```bash
$ file enc && wc -m enc && wc -c enc
enc: Unicode text, UTF-8 text, with no line terminators
19 enc
57 enc
$ xxd -l 12 enc
00000000: e781 a9e6 8daf e48d 94e4 99bb  ............
```

Notice two immediate forensic clues in that output: `with no line terminators` tells you every byte in `enc` belongs to the payload (so `19 × 2 = 38` decoded ASCII characters), and printable ASCII bytes occupy `0x20..0x7E` (with letters, digits, and braces sitting between `0x30` and `0x7D`). Shifting one byte left by 8 bits and adding the next produces 16-bit integers roughly between `0x4130` and `0x7A7D`—a band dominated almost entirely by Unicode's CJK Unified Ideographs block (`U+4E00..U+9FFF`).

---

## Tracing UTF-8 Wire Bytes Back to 16-Bit Code Points

Watch what happens to the first two ASCII characters of any picoCTF flag (`'p'` = `0x70`, `'i'` = `0x69`) as they pass through the packer and get written out as UTF-8:

```text
Input bytes:      'p' (0x70 = 0111 0000)      'i' (0x69 = 0110 1001)
                         \                        /
16-bit pack:              [ 0111 0000 | 0110 1001 ]  = U+7069 ('灩')
                            ^^^^ ^^^^^^   ^^ ^^^^
UTF-8 3-byte frame:   1110[0111]  10[000001]  10[101001]
                         0xE7        0x81        0xA9   <-- raw bytes in enc
```

Notice why inspecting `enc` in a hex editor (`e7 81 a9 e6 8d af ...`) does *not* directly show `70 69 63 6f`: Python opened `enc` in UTF-8 text mode, so each 16-bit code point `U+7069` was re-framed into UTF-8's 3-byte template `1110xxxx 10xxxxxx 10xxxxxx`. Decoding UTF-8 back into code points strips the `1110`/`10`/`10` framing bits and restores the exact 16-bit word `0x7069`:

1. `灩` (`U+7069`): high byte `0x70` (`112` = `'p'`), low byte `0x69` (`105` = `'i'`).
2. `捯` (`U+636F`): high byte `0x63` (`99` = `'c'`), low byte `0x6F` (`111` = `'o'`).
3. `䍔` (`U+4354`): high byte `0x43` (`67` = `'C'`), low byte `0x54` (`84` = `'T'`).
4. `䙻` (`U+467B`): high byte `0x46` (`70` = `'F'`), low byte `0x7B` (`123` = `'{'`).

You can read `"picoCTF{"` straight off the first four hex code points before running a single line of solver code.

---

## Two Clean Ways to Invert the Packing

Because every original character fits cleanly inside 8 unsigned bits (`0..255`), the bit-shift `(hi << 8) + lo` has zero overlap between the upper and lower halves and loses no information.

### Method 1: Explicit Bit Masking in Python

Right-shifting by 8 (`>> 8`) isolates the upper byte; masking with `0xFF` (`& 0xFF`) drops the upper byte and leaves the lower 8 bits:

```python
with open("enc", "r", encoding="utf-8") as f:
    enc = f.read().rstrip("\n")

recovered = []
for ch in enc:
    codepoint = ord(ch)
    hi = (codepoint >> 8) & 0xFF
    lo = codepoint & 0xFF
    print(f"{ch} -> U+{codepoint:04X} -> {chr(hi)!r}, {chr(lo)!r}")
    recovered.append(chr(hi) + chr(lo))

print("\nFlag:", "".join(recovered))
```

Note the deliberate use of `.rstrip("\n")` instead of `.strip()`: if an encoder ever packed trailing whitespace such as `0x20` (`' '`) into the final glyph, `.strip()` would silently discard it, whereas `.rstrip("\n")` removes only a file-ending newline if present.

### Method 2: Leveraging `utf-16-be` Directly

Think about what a sequence of `(hi << 8) | lo` 16-bit integers represents: **big-endian UTF-16 code units**. Telling Python to encode the decoded string as `utf-16-be` writes out the raw high byte followed by the raw low byte for each code point—and you can even verify it with `iconv` right from the shell:

```bash
$ iconv -f UTF-8 -t UTF-16BE enc && echo
```

Or in Python:

```python
with open("enc", "r", encoding="utf-8") as f:
    enc = f.read().rstrip("\n")

flag = enc.encode("utf-16-be").decode("ascii")
print(flag)
```

---

## Subtle Failure Modes & Encoding Security Lessons

Bit-packing two bytes into a Unicode code point looks harmless on clean even-length ASCII, yet breaks in nasty ways if you try to reuse the pattern on arbitrary input:

- **Odd-length crash:** `range(0, len(flag), 2)` followed by `flag[i + 1]` throws `IndexError` on odd-length strings. Real binary-to-text framers track explicit byte length or pad with PKCS#7/NUL handling.
- **Surrogate-pair crash (`U+D800..U+DFFF`):** If arbitrary binary bytes `0xD8..0xDF` land in `hi`, `chr()` emits a lone UTF-16 surrogate. Writing that string to a UTF-8 file raises `UnicodeEncodeError: surrogates not allowed`, and `.encode("utf-16-be")` refuses lone surrogates too unless you pass `errors="surrogatepass"`.
- **The BOM trap:** Calling `.encode("utf-16")` instead of `"utf-16-be"` switches to host endianness (little-endian on x86-64, scrambling every byte pair) and prepends a `0xFF 0xFE` Byte Order Mark that breaks `.decode("ascii")`.
- **Parser differentials in production:** In real web and API stacks, encoding confusion—for instance when a UTF-8 proxy or WAF inspects raw bytes differently from a backend runtime using UTF-16 code units (Java `char`, JavaScript `.charCodeAt()`, or Windows `wchar_t`)—creates classic filter bypasses and path-normalization bugs. Always normalize ingress to canonical UTF-8 with strict error handling (`errors="strict"`), reject lone surrogates (`0xD800..0xDFFF`) instead of silently substituting `U+FFFD`, and flag unexpected high-codepoint CJK/BMP blocks in strictly ASCII telemetry fields.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/automation/sui.gif)
