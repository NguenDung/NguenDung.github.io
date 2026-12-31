---
title: "CryptoHack — ASCII, Hex & Base64 Pipelines"
description: "CryptoHack General walkthrough: converting between integer arrays, hex strings, raw bytes, and Base64 cleanly using Python 3 standard library."
pubDate: "2025-06-30"
slug: "cryptohack-ascii-hex-base64"
category: "Crypto"
series: "cryptohack"
seriesOrder: 1
difficulty: "Beginner"
tags: ["cryptohack", "crypto", "encoding", "automation"]
officialUrl: "https://cryptohack.org/"
comments: true
readingTime: 4
---

Halloo — **SuiiKawaii** dessu!! ✨ Welcome to the very first note in our **CryptoHack General** series! Before touching RSA moduli or elliptic curves, every cryptographer has to build rock-solid instincts for **ASCII**, **Hexadecimal**, **Base64**, and **Big Integers**—because mixing up `str` and `bytes` is the #1 bug in beginner solve scripts.

![Suisei Book](/assets/images/advice/book.gif)

---

## Encoding Is Representation, Not Encryption

In CTFs and real-world protocols, data constantly changes clothing without changing meaning:

- **ASCII / Byte Arrays:** Each byte is an integer in `0..255` (`0x00..0xff`). Printable ASCII lives in `32..126`.
- **Hexadecimal (Base16):** Represents every 1 byte as **2 hex characters** (`0x41` = `'A'`), doubling the text length.
- **Base64:** Packs **3 raw bytes (24 bits)** into **4 printable 6-bit characters** (`A–Z`, `a–z`, `0–9`, `+`, `/`, padded with `=`), expanding size by roughly 33%.
- **Big-Endian Integers:** Cryptographic math operates on giant integers rather than byte arrays—for example, interpreting `b"HELLO"` as $0x48454c4c4f = 310400273487$.

In Python 3, keep a strict wall between **human-readable `str`** and **raw binary `bytes`**.

---

## Solving CryptoHack's Core Representation Challenges

The first three CryptoHack General challenges test ASCII ordinals, Hex-to-Base64 conversion, and Bytes-to-Integer decoding. Here is a clean, dependency-free Python 3 solution covering all three:

```python
import base64

# 1. ASCII ordinals -> bytes / string
ords = [
    99, 114, 121, 112, 116, 111, 123, 65, 83, 67, 73, 73,
    95, 112, 114, 49, 110, 116, 52, 98, 108, 51, 125,
]
ascii_text = bytes(ords).decode("ascii")
print("ASCII:", ascii_text)

# 2. Hex string -> raw bytes -> Base64 string
hex_str = "72bca9b68fc16ac7beeb8f849dca1d8a783e8acf9679bf9269f7bf"
raw_bytes = bytes.fromhex(hex_str)
b64_str = base64.b64encode(raw_bytes).decode("ascii")
print("Base64:", b64_str)

# 3. Giant decimal integer -> big-endian bytes (Stdlib equivalent of long_to_bytes)
big_int = 11515195063862318899931685488813747395775516287289682636499965282714637259206269
byte_len = (big_int.bit_length() + 7) // 8
recovered_flag = big_int.to_bytes(byte_len, byteorder="big").decode("utf-8")
print("BigInt Flag:", recovered_flag)
```

---

## The Classic Trap: Encoding Hex Characters Instead of Raw Bytes

One mistake bites almost everyone on their first attempt at `Hex -> Base64`: calling `base64.b64encode(hex_str.encode())` directly! That encodes the **ASCII characters `'7'`, `'2'`, `'b'`, `'c'`...** (twice as many bytes!) instead of the binary octets `0x72, 0xbc, 0xa9...`.

Let's compare the two outputs side-by-side:

```python
import base64

hex_str = "72bca9b68fc16ac7"

# WRONG: Base64-encoding the ASCII characters of the hex string
wrong = base64.b64encode(hex_str.encode("ascii")).decode()

# RIGHT: Parse hex to raw octets FIRST, then Base64-encode
right = base64.b64encode(bytes.fromhex(hex_str)).decode()

print(f"Wrong ({len(wrong)} chars): {wrong}")
print(f"Right ({len(right)} chars): {right}")
assert bytes.fromhex(hex_str) == base64.b64decode(right)
```

```text
Wrong (24 chars): NzJiY2E5YjY4ZmMxNmFjNw==
Right (12 chars): crypto/Basc=
```

Why did that happen? Because `bytes.fromhex("72bca9b68fc16ac7")` produces 8 binary bytes (`0x72 0xbc 0xa9 0xb6 0x8f 0xc1 0x6a 0xc7`). Grouping those 64 bits into 6-bit chunks (`011100` `101011` `110010` ...) maps directly to `crypto/Basc` plus one `=` padding character to align on a 4-character boundary. Conversely, `"72bca9b68fc16ac7".encode("ascii")` is 16 bytes long, inflating the Base64 string to 24 characters and corrupting the decoded payload.

---

## Stdlib `int.to_bytes` vs `pycryptodome` & CLI Triage

When moving from General challenges into RSA, you will see `Crypto.Util.number.bytes_to_long` and `long_to_bytes` everywhere. Knowing how Python's built-in `int.from_bytes` and `int.to_bytes` map to them saves you in minimal environments—and forces you to be explicit about **endianness** (`"big"` for network protocols and RSA math, `"little"` for x86 stack integers and Curve25519 scalars):

```python
from Crypto.Util.number import bytes_to_long, long_to_bytes

msg = b"suisei"
n_std = int.from_bytes(msg, "big")
n_crypto = bytes_to_long(msg)
assert n_std == n_crypto
assert long_to_bytes(n_crypto) == n_std.to_bytes((n_std.bit_length() + 7) // 8, "big")

# Little-endian flips the byte order completely!
assert int.from_bytes(msg, "little") != n_std
```

For quick terminal inspection without opening a Python REPL, standard POSIX utilities handle hex, Base64, and URL-safe Base64 pipelines cleanly:

```bash
# Decode a hex string into raw bytes, then pipe directly to Base64
printf '72bca9b68fc16ac7beeb8f849dca1d8a783e8acf9679bf9269f7bf' | xxd -r -p | base64

# Decode a Base64URL JWT header segment (converting '-' -> '+' and '_' -> '/')
printf 'eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCJ9' | tr '_-' '/+' | base64 -d
```

### Key Takeaways & Defensive Notes
- **Always canonicalize before hashing or signing:** In production APIs, HMAC and signature verification bugs frequently happen when one microservice hashes a lowercase hex string while another hashes the raw decoded bytes.
- **Mind Base64 alphabets & padding:** JWTs, OAuth state tokens, and URLs rely on **URL-safe Base64** (`base64.urlsafe_b64decode` with `-` and `_`, often omitting `=` padding). Passing unpadded URL-safe tokens to a strict standard decoder triggers subtle parser rejections or truncation bugs.
- **Never treat Base64 or Hex as confidentiality:** Both are trivial, unkeyed encodings—any client or proxy can reverse them instantaneously without secrets.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
