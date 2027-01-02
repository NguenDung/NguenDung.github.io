---
title: "picoCTF 2024 — Endianness: Byte-Order Representation in x86-64 & Network"
description: "Converting cleanly between host byte order and network byte order (htonl/ntohl) — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-10-06"
slug: "picoctf-2024-endianness-little-vs-big-endian-c"
category: "Pwn"
series: "picoctf"
seriesOrder: 55
difficulty: "Beginner"
tags: ["picoctf", "pwn", "elf-internals", "encoding"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 5
---

Write `0x41424344` onto an x86-64 stack inside `gdb` and dump raw bytes with `x/4bx $rsp`: the debugger prints `44 43 42 41` backwards across consecutive addresses. Run `x/1wx $rsp` at the exact same pointer, and `gdb` hands back `0x41424344` right side up.

That friction between **byte-addressable RAM** and **human-readable hexadecimal integers** trips up almost everyone starting systems programming or binary exploitation (**SuiiKawaii** here with a foundational Pwn note). **picoCTF 2024 — Endianness** turns that exact hardware quirk into a fast exercise: given a random 5-character ASCII word, produce both its little-endian and big-endian hex representations.

![Suisei Intro](/assets/images/natas/suipad.gif)

---

## Multi-Byte Scalars vs. Byte Arrays

Endianness only applies when a CPU stores or loads a **multi-byte scalar** (`uint16_t`, `uint32_t`, `uint64_t`, or a 64-bit pointer) in byte-addressable memory:

```text
  Scalar value: uint32_t x = 0x41424344   (MSB = 0x41, LSB = 0x44)

  Address        Big-Endian (Network)      Little-Endian (x86-64)
  -----------------------------------------------------------------
  0x1000         0x41  (MSB first)         0x44  (LSB first)
  0x1001         0x42                      0x43
  0x1002         0x43                      0x42
  0x1003         0x44  (LSB last)          0x41  (MSB last)

  Meanwhile, char s[] = "ABCD":
  0x1000..1003   41 42 43 44               41 42 43 44  (strings never flip!)
```

That contrast explains a common misconception: an ordinary C string `char s[] = "blarp";` is an array of 1-byte `char` elements, so `s[0]` is always `'b'` (`0x62`) at the lowest address regardless of CPU architecture. In `challenge.c`, `find_little_endian()` reverses the 5-byte word to simulate reading a multi-byte value from low memory upward on an x86-64 host, while `find_big_endian()` keeps the bytes in left-to-right MSB-first order.

Why do x86-64 and ARM64 default to little-endian while network protocols mandate big-endian? Little-endian makes width truncation free in hardware and C: if a 32-bit integer `0x00000044` sits at `0x1000`, casting `(uint8_t *)ptr` or `(uint16_t *)ptr` reads `0x44` at the exact same base address `0x1000` with zero pointer offset math. Big-endian won on the wire (`RFC 1700` network byte order) because routers and switches inspecting streaming packets can read the IP version nibble, protocol flags, and high-order length bits immediately as byte `0` arrives, without buffering trailing bytes first.

Another practical detail shows up when moving from 5-byte puzzles to real 64-bit Pwn exploits: CPUs do not have a 5-byte register width—integers live in 4-byte (`uint32_t`) or 8-byte (`uint64_t`) slots. When a canonical 64-bit user-space return address such as `0x0000000000401196` is packed in little-endian (`\x96\x11\x40\x00\x00\x00\x00\x00`), the upper zero bytes land at the *end* of the byte sequence. That ordering is why `strcpy()` or `printf()` payloads truncate right after the first null byte (`0x00`), and why ROP chains often place a single return gadget at the end of a string copy instead of chaining multiple 64-bit addresses containing zeros.

---

## Observing Host vs. Network Order in C & GDB

POSIX sockets expose `htonl()` / `ntohl()` (`<arpa/inet.h>`) precisely because x86-64 hosts run little-endian while IPv4, IPv6, TCP, and UDP headers mandate big-endian (**network byte order**):

```c
#include <arpa/inet.h>
#include <stdint.h>
#include <stdio.h>

int main(void) {
    uint32_t host_val = 0x41424344;
    uint32_t net_val  = htonl(host_val); // Flips on little-endian; no-op on big-endian

    uint8_t *p_host = (uint8_t *)&host_val;
    uint8_t *p_net  = (uint8_t *)&net_val;

    printf("x86-64 host memory: %02x %02x %02x %02x\n",
           p_host[0], p_host[1], p_host[2], p_host[3]);
    printf("Network big-endian: %02x %02x %02x %02x\n",
           p_net[0], p_net[1], p_net[2], p_net[3]);
    return 0;
}
```

Compiling and inspecting the ELF metadata plus live stack bytes confirms the hardware behavior directly:

```bash
$ gcc -O0 -g endian_demo.c -o endian_demo
$ readelf -h ./endian_demo | grep Data
  Data:                              2's complement, little endian

$ ./endian_demo
x86-64 host memory: 44 43 42 41
Network big-endian: 41 42 43 44

$ gdb -q ./endian_demo -ex 'b main' -ex 'r' -ex 'set *(int*)$rsp = 0x41424344' -ex 'x/4bx $rsp' -ex 'x/1wx $rsp' -ex 'quit'
0x7fffffffe1a0: 0x44    0x43    0x42    0x41
0x7fffffffe1a0: 0x41424344
```

You can verify any 5-character prompt word (`suise` in the example below) in Python, and see how `struct.pack` encodes fixed-width integers explicitly:

```python
import struct

word = "suise"
raw = word.encode("ascii")

print(f"Big-endian    : {raw.hex()}")         # 7375697365
print(f"Little-endian : {raw[::-1].hex()}")    # 6573697573

# Fixed-width 32-bit packing: explicit '<' vs '>' never depends on host CPU
print("LE u32:", struct.pack("<I", 0x41424344).hex())  # 44434241
print("BE u32:", struct.pack(">I", 0x41424344).hex())  # 41424344
```

---

## Real-World Bugs & Subtle Failure Modes

Mixing up byte order doesn't just break CTF inputs—it causes security bugs across parsers, kernels, and exploit development:

- **Exploit payload corruption:** Sending an ASCII hex address or forgetting `<Q` (`p64(addr)` in `pwntools`) writes the return pointer backwards onto the stack, jumping straight into unmapped memory (`SIGSEGV`).
- **Unaligned pointer casting in C:** Casting a raw packet buffer via `uint32_t len = *(uint32_t *)(buf + 2);` fails on big-endian inputs and triggers **Undefined Behavior** (`-fsanitize=undefined` alignment errors) when `buf + 2` isn't 4-byte aligned.
- **Wide-character parser evasion:** UTF-16LE (`'<'` = `0x3c 0x00`) vs. UTF-16BE (`0x00 0x3c`) routinely fools naive WAF or log signatures that scan only single-byte ASCII patterns.

Inspecting a live packet capture or an ELF binary header reinforces this distinction in real triage. When `tshark -x` dumps a TCP SYN segment bound for HTTPS (`443`, or `0x01bb`), the two-byte destination port field sits in the packet capture as `01 bb` (big-endian network order), whereas inspecting `uint16_t port = htons(443);` in x86-64 RAM shows `bb 01` at the lower byte address. Notice also that on a big-endian CPU, `<arpa/inet.h>` compiles `htons()` and `htonl()` down to zero-cost no-op macros, whereas on little-endian x86-64 the compiler emits a single `bswap` instruction. Similarly, `readelf -h` exposes `e_ident[EI_DATA]` (`ELFDATA2LSB` for little-endian vs. `ELFDATA2MSB` for big-endian) right inside the first 16 bytes of the ELF header so loaders and disassemblers know how to decode every multi-byte section offset and entry address that follows, and `xxd -e -g4` lets you view binary dumps grouped as 32-bit little-endian words directly from the shell.

---

## Defensive Engineering Checklist

- **Deserialize network fields with explicit unsigned shifts:** Avoid direct struct casts over raw sockets; reconstruct big-endian integers deterministically:
  ```c
  uint32_t val = ((uint32_t)buf[0] << 24) | ((uint32_t)buf[1] << 16) |
                 ((uint32_t)buf[2] << 8)  |  (uint32_t)buf[3];
  ```
  *(Casting `buf[0]` to `uint32_t` before `<< 24` prevents signed `int` shift overflow in C.)*
- **Pin explicit byte-order prefixes in Python:** Always write `<` or `>` in `struct.pack`/`unpack` instead of relying on native host order (`@`).
- **Fuzz parsers under UBSan:** Compile protocol and binary-format parsers with `-fsanitize=undefined,address` in CI to catch unaligned reads and signed shift bugs early.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
