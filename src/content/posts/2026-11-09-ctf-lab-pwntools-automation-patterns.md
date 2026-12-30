---
title: "CTF Field Lab — Python Pwntools & Socket Automation Patterns"
description: "Reusable Python pwntools templates for CTF remote challenges: packing 32/64-bit integers, clean recvuntil parsing, and local vs remote toggling."
pubDate: "2026-03-30"
slug: "ctf-lab-pwntools-automation-patterns"
category: "Pwn"
series: "ctf-labs"
seriesOrder: 9
difficulty: "Intermediate"
tags: ["ctf-labs", "pwn", "sockets", "automation", "pwntools", "mitigations"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 4
---

# CTF Field Lab — Python Pwntools & Socket Automation Patterns

Halloo **SuiiKawaii** dessu!! Typing hex bytes by hand into `nc` is pain — **pwntools** lets you write clean, repeatable Python solvers in 15 lines!

![Suisei](/assets/images/linux/suimaid.gif)

## Task

Build a reusable local-vs-remote pwntools template for interactive binary & crypto socket services.

---

## A little bit of Theory

- `p32(addr)` / `p64(addr)` automatically pack integers in little-endian byte order.
- `u32(data)` / `u64(data.ljust(8, b"\x00"))` unpack raw leaked bytes back to Python integers.
- Always pass `context.binary = elf` so architecture and endianness configure automatically!

---

## Solution

```python
from pwn import *

elf = context.binary = ELF("./chall", checksec=False)
context.log_level = "info"

def start():
    if args.REMOTE:
        return remote("saturn.picoctf.net", 12345)
    return process([elf.path])

io = start()
io.recvuntil(b"Prompt: ")
io.sendline(b"test_input")
print(io.recvline().decode(errors="ignore"))
io.interactive()
```

Run locally with `python3 solve.py` and switch to remote with `python3 solve.py REMOTE`!

---

## Troubleshooting & Defense

- Always handle binary data as `bytes` (`b"..."`), never raw Python `str`, to avoid `TypeError` or UTF-8 encoding mangling.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
