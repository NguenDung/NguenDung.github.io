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
readingTime: 4
---

Konbanwa — **SuiiKawaii** here! 💙✨ Before you ever build a ROP chain or parse an ELF header in binary exploitation, you have to think in raw bytes. **picoCTF 2024 — Endianness** is a crisp warm-up on how multi-byte values look in memory on x86-64 versus network byte order—and why mixing them up breaks parsers, shellcode, and exploit payloads alike.

![Suisei Intro](/assets/images/advice/book.gif)

---

## Challenge Context

Upon connecting to the challenge service (or inspecting the provided `challenge.c` source), the program generates a random 5-character ASCII word—say, `blarp`—and asks you for two hexadecimal answers:
1. Its **little-endian** representation.
2. Its **big-endian** representation.

While five characters is simple enough to convert by hand using an ASCII table, understanding *why* the bytes flip—and when they do *not* flip—is foundational for every Pwn, reverse engineering, and systems programming task.

---

## Memory Layout Mechanics: Little vs. Big Endian

Endianness describes the byte ordering used when storing a **multi-byte scalar** (like a 32-bit `uint32_t` or 64-bit pointer) in byte-addressable RAM:

- **Big-endian (network byte order):** The Most Significant Byte (MSB) sits at the lowest memory address, matching how humans write hexadecimal numbers left-to-right.
- **Little-endian (x86 / x86-64 / default ARM64):** The Least Significant Byte (LSB) sits at the lowest memory address.

Consider storing the 32-bit integer `0x41424344` (`'A' 'B' 'C' 'D'`) in C and converting it via POSIX `<arpa/inet.h>` helpers:

```c
#include <arpa/inet.h>
#include <stdint.h>
#include <stdio.h>

int main(void) {
    uint32_t host_val = 0x41424344;
    uint32_t net_val  = htonl(host_val); // Host-to-network long (big-endian)

    uint8_t *p_host = (uint8_t *)&host_val;
    uint8_t *p_net  = (uint8_t *)&net_val;

    printf("x86-64 host memory: %02x %02x %02x %02x\n",
           p_host[0], p_host[1], p_host[2], p_host[3]);
    printf("Network big-endian: %02x %02x %02x %02x\n",
           p_net[0], p_net[1], p_net[2], p_net[3]);
    return 0;
}
```

Compiling and running on x86-64 Linux prints:

```text
x86-64 host memory: 44 43 42 41
Network big-endian: 41 42 43 44
```

An important nuance trips up many beginners: an ordinary C string `char s[] = "blarp";` is an array of 1-byte characters, so `'b'` is always stored at `s[0]` (`0x62`) and `'p'` at `s[4]` (`0x70`) regardless of CPU endianness. The byte reversal in the challenge (`find_little_endian` vs. `find_big_endian` in the source) models what happens when a program interprets a multi-byte word from low memory upward versus writing its hexadecimal bytes MSB-first.

---

## Step-by-Step Verification in Python & GDB

For any 5-character prompt word `w` (for example, `w = "suise"`), big-endian hex keeps the bytes in left-to-right string order, while little-endian hex reverses the byte order:

```python
word = "suise"
raw = word.encode("ascii")

big_endian_hex = raw.hex()
little_endian_hex = raw[::-1].hex()

print(f"Word          : {word}")
print(f"Big-endian    : {big_endian_hex}")     # 7375697365
print(f"Little-endian : {little_endian_hex}")  # 6573697573
```

You can observe this exact hardware behavior live inside `gdb` by writing `0x41424344` onto the x86-64 stack and examining the same address both byte-by-byte (`x/4bx`) and as a 32-bit word (`x/1wx`):

```bash
$ gdb -q ./endian_demo -ex 'b main' -ex 'r' -ex 'set *(int*)$rsp = 0x41424344' -ex 'x/4bx $rsp' -ex 'x/1wx $rsp' -ex 'quit'
0x7fffffffe1a0: 0x44    0x43    0x42    0x41
0x7fffffffe1a0: 0x41424344
```

At address `0x7fffffffe1a0`, byte `0` holds `0x44` (`'D'`), yet inspecting the 32-bit integer reconstructs `0x41424344`. In binary exploitation, forgetting this reversal when sending a 64-bit return address such as `0x0000000000401196` over a socket causes the target stack frame to jump to corrupted bytes—which is why `pwntools` provides `p64(addr)` (`struct.pack("<Q", addr)`). Likewise, when you inspect a raw TCP packet capture in Wireshark or parse an IPv4 header in C, multi-byte fields such as port numbers and packet lengths arrive in big-endian network order and must pass through `ntohs()` or `ntohl()` before arithmetic comparisons.

---

## Defensive Engineering Takeaways

- **Never cast raw network buffers directly to C structs:** Always deserialize fixed-width protocol integers explicitly via `ntohl`/`ntohs` or explicit unsigned byte shifts (`((uint32_t)buf[0] << 24) | ...`) to eliminate both endianness bugs and unaligned-pointer undefined behavior.
- **Check ELF & file-format headers explicitly:** Binary parsers and loaders must inspect `e_ident[EI_DATA]` (`ELFDATA2LSB` vs. `ELFDATA2MSB`) before interpreting section offsets or entry points.
- **Pin `struct` byte-order prefixes in Python:** Always declare `<` (little-endian) or `>` (big-endian) in `struct.pack`/`unpack` instead of relying on native host byte order (`@`).

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
