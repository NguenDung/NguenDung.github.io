---
title: "CTF Field Lab — GDB & pwndbg Essential Commands Reference"
description: "High-speed dynamic debugging cheat sheet for GDB and pwndbg: breakpoints, memory inspection, cyclic patterns, vmmap, and heap visualization."
pubDate: "2026-04-11"
slug: "ctf-lab-gdb-pwndbg-quickstart"
category: "Pwn"
series: "ctf-labs"
seriesOrder: 4
difficulty: "Beginner"
tags: ["ctf-labs", "pwn", "gdb", "reverse-engineering", "x86-64", "heap", "mitigations"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! Raw `gdb` prints minimal context by default, forcing you to type `info registers` and `x/10i $rip` after every single step. Adding **pwndbg** gives you a live tactical dashboard—registers, disassembly, dereferenced stack pointers, and call trace—plus heap and PIE helpers that cut binary triage time dramatically.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Attaching, Symbols & PIE-Safe Breakpoints

Most modern binaries are compiled as Position-Independent Executables (**PIE**), meaning their code base address is randomized by ASLR on each run (or mapped at `0x555555554000` inside GDB when ASLR is disabled). Setting `b *0x1234` before starting the process fails because `0x1234` is an unmapped file offset.

Always pause at entry first with `start` (breaks at `main` if symbols exist) or `starti` (breaks at the very first `ld-linux` instruction on stripped binaries), then use pwndbg's `$rebase()` or `piebase` helpers.

```gdb
# Launch and pause safely so dynamic segments & PIE bases are mapped
start                          # Pause at main()
starti                         # Pause at _start / ld-linux (best for stripped binaries)

# PIE-aware breakpoints using Ghidra/objdump offsets
piebase                        # Print runtime base address (e.g., 0x555555554000)
b *$rebase(0x11a9)             # Break at binary offset 0x11a9 regardless of PIE base
b *main+48                     # Break at symbolic offset

# Stepping & flow control
ni                             # Step over calls (next instruction)
si                             # Step into calls (step instruction)
finish                         # Execute until the current function returns
set follow-fork-mode child     # Follow child process if challenge calls fork()
```

---

## Memory Inspection & Pointer Dereferencing

Standard GDB `x/<count><format><size>` (`x/20gx $rsp` for 20 giant 64-bit hex words, `x/16i $rip` for disassembly, `x/s <addr>` for C strings) is still essential, but pwndbg's `telescope` (`tele`) is faster because it recursively follows pointer chains and highlights whether an address lives in code, stack, heap, or `libc`.

```text
pwndbg> vmmap
LEGEND: STACK | HEAP | CODE | DATA | WX | RODATA
    0x555555554000     0x555555555000 r--p     1000      0 /work/chall
    0x555555555000     0x555555556000 r-xp     1000   1000 /work/chall
    0x555555558000     0x555555559000 rw-p     1000   3000 /work/chall
    0x7ffff7d8c000     0x7ffff7db4000 r--p    28000      0 /usr/lib/x86_64-linux-gnu/libc.so.6
    0x7ffffffdd000     0x7ffffffff000 rw-p    22000      0 [stack]

pwndbg> cyclic -l 0x616161616161616a
Finding cyclic pattern of 8 bytes: b'jaaaaaaa' (hex: 0x6a61616161616161)
Found at offset 72

pwndbg> got
State of the GOT of /work/chall:
GOT protection: Partial RELRO | Found 4 GOT entries passing the filter
[0x555555558018] fgets@GLIBC_2.2.5 -> 0x7ffff7e0b680 (fgets)
[0x555555558020] puts@GLIBC_2.2.5  -> 0x7ffff7e0d0d0 (puts)
```

Combine `vmmap` with `search -s "/bin/sh"` or `p/x $rbp - $rax` to calculate exact buffer-to-saved-RBP distances without manual hex subtraction. Notice also that `cyclic 120` generates an 8-byte De Bruijn sequence by default on 64-bit targets; after a crash, pass the value in `$rsp` (`x/gx $rsp` or `cyclic -l $rsp`) rather than assuming `$rip` caught a non-canonical address.

---

## Inspecting glibc Heap Chunks & Bins

When debugging `malloc`/`free` logic errors (double-free, use-after-free, off-by-one chunk size corruption), pwndbg visualizes allocator metadata directly instead of forcing you to decode chunk headers by hand:

```gdb
# Print all chunks sequentially in the main arena with color-coded boundaries
vis_heap_chunks

# Inspect populated allocator freelists (tcache, fastbins, unsorted, small, large)
bins
tcachebins

# Inspect a specific malloc user pointer (shows chunk header at ptr - 0x10)
parseheap
dq 0x55555555b290 6

# Example bins output:
# tcachebins
# 0x20 [  2]: 0x55555555b2c0 —▸ 0x55555555b2a0 ◂— 0x0
# unsortedbin
# all: 0x55555555b2d0 —▸ 0x7ffff7f89ce0 (main_arena+96) ◂— 0x55555555b2d0
```

On glibc 2.32+, keep in mind that `tcache` and `fastbin` `fd` pointers are XOR-mangled using **Safe-Linking** (`(chunk_addr >> 12) ^ next_ptr`). `pwndbg` automatically unmangles and displays the decoded target pointer alongside the raw mangled value.

---

## Reproducible Batch Triage & Defensive Notes

Rather than retyping the same 10 commands on every restart, script deterministic triage with `gdb -batch` or connect `pwntools` (`gdb.attach(p, gdbscript=...)`). Make sure your local `libc` and `ld-linux` match the lab environment using Docker or `patchelf` so heap offsets and struct layouts remain identical.

```bash
# Reproducible non-interactive crash & register dump from a lab input file
gdb -batch \
  -ex "run < crash_input.bin" \
  -ex "info registers rip rsp rbp" \
  -ex "x/4gx \$rsp" \
  -ex "bt" \
  ./chall
```

From a defensive perspective, debugging crashes cleanly is the fastest way to catch **UBSan/ASan** violations during development: compile test suites with `-fsanitize=address,undefined -g` in CI so stack overflows, out-of-bounds reads, and use-after-free bugs fail deterministically before release binaries are ever stripped.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/advice/suihi.gif)
