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
readingTime: 6
---

The first time you load a stripped PIE binary into vanilla `gdb`, almost everything feels broken: `info functions` returns empty, `b *0x11a9` fails with a memory-access error, and each `ni` prints a single instruction without register or stack state. Installing **pwndbg** gives you a live register, disassembly, stack-dereference, and heap dashboard—while understanding how GDB interacts with ASLR, `ptrace`, and x86-64 stack frames keeps you from misreading crashes.

![Suisei Intro](/assets/images/manpage/suipad.gif)

---

## PIE Bases, Entry Hooks, and Breakpoint Workflow

Modern Linux executables ship with Position-Independent Executable (**PIE**) enabled, meaning the kernel loads code at an ASLR-randomized address on every launch. Inside GDB, `disable-randomization` defaults to `on`, which locks the PIE base at a deterministic address (`0x555555554000` on x86-64) once the binary is mapped—but before `run` or `start`, those pages do not exist yet, so `b *0x11a9` fails because `0x11a9` is a relative file offset, not a mapped address.

Start every session with `start` (breaks at `main` when symbols exist) or `starti` (pauses at the very first `ld-linux` instruction—mandatory for stripped binaries or targets that hide `ptrace` anti-debug checks inside `.init_array` constructors before `main` runs).

```gdb
# Launch and pause safely so dynamic segments & PIE bases are mapped
start                          # Pause at main()
starti                         # Pause at _start / ld-linux (best for stripped binaries)

# PIE-aware breakpoints using Ghidra/objdump offsets
piebase                        # Print runtime base address (e.g., 0x555555554000)
b *$rebase(0x11a9)             # Break at binary offset 0x11a9 regardless of PIE base
b *main+48                     # Break at symbolic offset
watch *0x7fffffffde40          # Hardware watchpoint: break when memory is written

# Stepping & process control
ni                             # Step over calls (next instruction)
si                             # Step into calls (step instruction)
finish                         # Execute until the current function returns
set follow-fork-mode child     # Follow child process if target calls fork()
```

Keep hardware watchpoints (`watch` / `rwatch`) in your back pocket for mystery state corruption: instead of single-stepping through 400 lines of parser code, set a watchpoint on the target variable or stack slot and let GDB stop on the exact instruction that modifies it. Pairing `nextcall` (`pwndbg` shortcut to run until the next `call` instruction) and `checksec` right inside the debugger also lets you verify binary mitigations (`NX`, `PIE`, `RELRO`, `Canary`) without leaving the prompt.

Two `ptrace` attachment quirks catch analysts on Linux hosts: first, Ubuntu and Debian set `kernel.yama.ptrace_scope = 1` by default, blocking `gdb -p <pid>` on unrelated user processes unless attached from a parent process or elevated shell. Second, debugging a `setuid` binary drops elevated privileges under `ptrace` and strips `LD_PRELOAD`/`LD_LIBRARY_PATH` unless GDB itself runs as root.

---

## Stack Frames, Memory Maps, and Cyclic Traps

Standard GDB `x/<count><format><size>` (`x/20gx $rsp` for 20 giant 64-bit hex words, `x/16i $rip` for disassembly, `x/s <addr>` for strings) remains fundamental, while `pwndbg`'s `telescope` (`tele`) recursively dereferences pointer chains and color-codes whether an address points to stack, heap, code, or `libc`.

```text
x86-64 Stack Frame (grows downward toward lower addresses)
  Low  [ $rsp ] ──▶ local buffer[64]  (overflow writes upward ─┐)
       [ ...  ]     padding / saved registers                   │
       [      ]     stack canary (fs:0x28)  ◀───────────────────┘
       [ $rbp ] ──▶ caller's saved RBP
  High [+0x08 ] ──▶ saved RIP (popped into $rip by `ret`)
```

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

One classic x86-64 `cyclic` gotcha trips up beginners constantly: `cyclic 120` emits an 8-byte De Bruijn pattern (`0x6a61616161616161`), which is **non-canonical** on x86-64 (user-space virtual addresses must lie in `0x0000000000000000`–`0x00007fffffffffff`). When `ret` tries to pop a non-canonical address, the CPU raises a General Protection Fault *before* updating `$rip`—so `$rip` still points to the `ret` instruction while the offending pattern sits at `[rsp]`. Always check `cyclic -l *(unsigned long*)$rsp` (or read `x/gx $rsp`) rather than checking `$rip`. Use `canary` to inspect the `fs:0x28` stack cookie directly, `p/x $rbp - $rax` to confirm exact local buffer-to-saved-RBP offsets, and `search -s "/bin/sh"` to locate useful strings across mapped `vmmap` pages.

---

## Decoding glibc Heap Chunks and Safe-Linking

When debugging `malloc`/`free` logic errors (double-free, use-after-free, off-by-one chunk size corruption), `pwndbg` parses allocator metadata straight from arena memory so you never have to decode chunk headers manually:

```gdb
# Print all chunks sequentially in the main arena with color-coded boundaries
vis_heap_chunks

# Inspect populated allocator freelists (tcache, fastbins, unsorted, small, large)
bins
tcachebins

# Inspect a specific malloc user pointer (chunk header sits at ptr - 0x10)
parseheap
dq 0x55555555b290 6

# Example bins output:
# tcachebins
# 0x20 [  2]: 0x55555555b2c0 —▸ 0x55555555b2a0 ◂— 0x0
# unsortedbin
# all: 0x55555555b2d0 —▸ 0x7ffff7f89ce0 (main_arena+96) ◂— 0x55555555b2d0
```

Two allocator details explain half of the surprises you see in `vis_heap_chunks`:
1. **Chunk overhead & `PREV_INUSE`:** Every 64-bit chunk starts with a `0x10`-byte header (`prev_size` + `size`), where the lowest three bits of `size` encode flags (`A=0x4` non-main arena, `M=0x2` mmaped, `P=0x1` `PREV_INUSE`). Because an allocated chunk's last 8 bytes can spill into the *next* chunk's unused `prev_size`, `malloc(0x18)` fits neatly inside a `0x20`-byte chunk (displayed as `0x21` when `PREV_INUSE` is set).
2. **Safe-Linking (glibc 2.32+):** `tcache` and `fastbin` `fd` pointers are XOR-mangled on disk/RAM as `(chunk_addr >> 12) ^ next_ptr`. `pwndbg` automatically unmangles and renders the decoded target pointer beside the stored value.

---

## Batch Triage, Parity, and Defensive Sanitizers

For crash inputs you want to replay deterministically without retyping commands, drive GDB with `-batch` or `pwntools`'s `gdb.attach()`. Be aware that GDB injects `LINES` and `COLUMNS` environment variables and uses the full binary path in `argv[0]`, which shifts stack addresses by tens of bytes compared to a bare shell or remote `socat` container. Clear them inside `.gdbinit` (`unset env LINES` and `unset env COLUMNS`), pin matching `libc`/`ld-linux` versions locally (`patchelf` or Docker), and run one sanity pass with `set disable-randomization off` before assuming offsets hold under real ASLR.

```bash
# Reproducible non-interactive crash & register dump from a lab input file
gdb -batch \
  -ex "unset env LINES" \
  -ex "unset env COLUMNS" \
  -ex "run < crash_input.bin" \
  -ex "info registers rip rsp rbp" \
  -ex "x/4gx \$rsp" \
  -ex "bt" \
  ./chall
```

On the defensive side, the best way to eliminate the memory bugs you hunt in GDB is catching them in CI before binaries are ever stripped: compile test and fuzzing builds (`libFuzzer` / AFL++) with `-fsanitize=address,undefined -fno-omit-frame-pointer -g` so out-of-bounds writes, integer overflows, and use-after-free bugs abort deterministically with exact source-line traces. Also keep `kernel.yama.ptrace_scope >= 1` enabled on production hosts so compromised user processes cannot attach `ptrace` to sibling sessions holding credentials in memory.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/advice/cinema.gif)
