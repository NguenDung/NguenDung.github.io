---
title: "CTF Field Lab — GDB & pwndbg Essential Commands Reference"
description: "High-speed dynamic debugging cheat sheet for GDB and pwndbg: breakpoints, memory inspection, cyclic patterns, vmmap, and heap visualization."
pubDate: "2026-02-27"
slug: "ctf-lab-gdb-pwndbg-quickstart"
category: "Pwn"
series: "ctf-labs"
seriesOrder: 7
difficulty: "Beginner"
tags: ["ctf-labs", "pwn", "gdb", "reverse-engineering", "x86-64", "heap", "mitigations"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 4
---

# CTF Field Lab — GDB & pwndbg Essential Commands Reference

Halloo **SuiiKawaii** dessu!! Plain GDB feels bare — adding **pwndbg** turns it into a full tactical HUD showing registers, disassembly, stack, and backtrace on every step!

![Suisei](/assets/images/wsl/hi.gif)

## Task

Master the top 15 GDB/pwndbg commands used across 95% of binary CTF challenges.

---

## A little bit of Theory

- Use `start` (breaks at `main`) instead of raw `run` so PIE addresses resolve cleanly.
- `ni` (*next instruction*) steps **over** function calls; `si` (*step instruction*) steps **into** them; `finish` runs until the current function returns.

---

## Solution

```gdb
# Launch & break
start                      # Run and pause at main()
b *main+42                 # Break at exact instruction offset

# Step & inspect
ni / si / c / finish       # Step over / into / continue / return
x/20gx $rsp                # Dump 20 64-bit hex words from stack
x/s 0x555555556004         # Print null-terminated C string

# pwndbg superpowers
vmmap                      # Show virtual memory layout (code, heap, libc, stack)
search picoCTF{            # Scan all mapped memory for a string
cyclic 100                 # Generate De Bruijn offset pattern
cyclic -l 0x61616167       # Compute exact offset from crash value
heap / bins                # Inspect glibc malloc chunks & freelist bins
```

---

## Troubleshooting & Defense

- Keep `p/x $rbp - $rax` handy in GDB to compute exact byte distances between any two stack/heap pointers in one command!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
