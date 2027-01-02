---
title: "pwn.college — Debugging Refresher: GDB, Breakpoints & Stack Inspection"
description: "Practical GDB & pwndbg workflow for inspecting registers, memory mappings, function frames, watchpoints, and core dumps without guesswork."
pubDate: "2024-05-29"
slug: "pwncollege-gdb-pwndbg-debugging-workflow"
category: "Reverse Engineering"
series: "pwncollege"
seriesOrder: 2
difficulty: "Beginner"
tags: ["pwncollege", "gdb", "reverse-engineering", "x86-64", "elf-internals", "sql-injection", "heap"]
featured: false
comments: true
readingTime: 4
---

Hello, **SuiiKawaii** here! ☄️💙 Static disassembly alone only takes you so far—the moment ASLR shifts the stack, PIE randomizes code addresses, or a loop mutates a buffer in memory, guessing from `objdump` turns into frustration. This note walks through the exact GDB + `pwndbg` debugging workflow used in pwn.college to inspect virtual memory layouts, set surgical breakpoints, and read stack frames with confidence.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## Starting Clean: `starti`, PIE Bases & `vmmap`

When you load an ELF binary into GDB (`gdb -q ./target`), the process hasn't started yet, so dynamic shared libraries (`libc.so.6`, `ld-linux-x86-64.so.2`) aren't mapped and PIE addresses aren't resolved. Running `starti` stops at the very first instruction of the dynamic linker (`_start` in `ld`), while `start` runs through libc initialization and breaks at `main` (if symbols exist).

Once paused, `vmmap` (in `pwndbg`) or `info proc mappings` (in vanilla GDB) reveals the entire virtual address layout and `rwx` permission bits:

```bash
gdb -q ./challenge
pwndbg> set disassembly-flavor intel
pwndbg> starti
pwndbg> vmmap
LEGEND: STACK | HEAP | CODE | DATA | RWX | RODATA
     0x555555554000     0x555555555000 r--p     1000 0      /home/hacker/challenge
     0x555555555000     0x555555556000 r-xp     1000 1000   /home/hacker/challenge
     0x555555557000     0x555555558000 rw-p     1000 3000   /home/hacker/challenge
     0x7ffff7d9b000     0x7ffff7dc3000 r--p    28000 0      /lib/x86_64-linux-gnu/libc.so.6
     0x7ffffffde000     0x7ffffffff000 rw-p    21000 0      [stack]
```

Notice the base address `0x555555554000`: GDB disables ASLR by default (`set disable-randomization on`), so PIE binaries consistently load at `0x555555554000`. If your static disassembler reports an instruction at offset `0x1249`, its live address in GDB is `0x555555554000 + 0x1249`.

---

## Registers, Calling Conventions & Stack Inspection

On Linux x86-64 (System V ABI), integer and pointer arguments are passed in registers in a fixed order before touching the stack: `rdi`, `rsi`, `rdx`, `rcx`, `r8`, `r9`, with return values coming back in `rax`. When `call func` executes, the CPU pushes the 8-byte return address onto the stack (`$rsp` decreases by 8) and jumps to `func`.

Inspecting `$rsp`, `$rbp`, and dereferenced pointers with `x/` or `pwndbg`'s `telescope` makes stack frame layout crystal clear:

```text
pwndbg> b *0x555555555249
pwndbg> continue
pwndbg> info registers rdi rsi rdx rax rsp rbp rip
rdi            0x7fffffffdf10      140737488346896
rsi            0x40                64
rdx            0x0                 0
rsp            0x7fffffffdf00      0x7fffffffdf00
rbp            0x7fffffffdf50      0x7fffffffdf50
rip            0x555555555249      0x555555555249

pwndbg> x/8gx $rsp
0x7fffffffdf00: 0x0000000000000000  0x00007fffffffdf10
0x7fffffffdf10: 0x4141414141414141  0x4141414141414141
0x7fffffffdf20: 0x0000000000000000  0x0000000000000000
0x7fffffffdf30: 0x0000000000000000  0x0000555555555300
pwndbg> x/2i $rip
=> 0x555555555249:  call   0x555555555090 <read@plt>
   0x55555555524e:  nop
```

From just those lines, you can measure the exact distance from the input buffer at `$rdi` (`0x7fffffffdf10`) to the saved `$rbp` (`0x7fffffffdf50`) and saved return address (`$rbp + 8 = 0x7fffffffdf58`)—zero trial-and-error required.

---

## Conditional Breakpoints & Hardware Watchpoints

Stepping line-by-line (`ni` to step over calls, `si` to step into calls) gets tedious inside thousand-iteration loops or allocator internals. Two GDB primitives eliminate that tedium:
1. **Conditional breakpoints**: Break only when a register or memory check hits a specific state.
2. **Hardware watchpoints**: Ask the CPU's debug registers to pause the exact instruction that writes to (`watch`) or reads (`rwatch`) a target memory address.

```bash
# Break at loop check only when index rcx reaches 32
(gdb) b *0x5555555552b0 if $rcx == 32

# Break the instant ANY instruction overwrites the saved return address slot
(gdb) watch *(unsigned long *)0x7fffffffdf58
Hardware watchpoint 2: *(unsigned long *)0x7fffffffdf58

# When watchpoint fires, print the call stack and frame boundaries
(gdb) backtrace
(gdb) info frame
```

Using `watch` on a critical variable, pointer, or saved return address catches off-by-one writes and heap metadata corruption at the exact instruction that caused them, long before a delayed `SIGSEGV` happens at function return.

---

## Core Dumps & Repeatable Debugging Scripts

When debugging a crashing binary outside an interactive prompt—or replaying a long setup sequence—avoid typing breakpoints manually every run. Save deterministic commands into a `.gdbinit` or `.gdb` command script, or inspect a post-mortem core dump directly:

```python
# debug_trace.py — load inside GDB via: source debug_trace.py
import gdb

class EntryProbe(gdb.Breakpoint):
    def stop(self):
        rdi = int(gdb.parse_and_eval("$rdi"))
        rsi = int(gdb.parse_and_eval("$rsi"))
        print(f"[trace] read_wrapper(buf=0x{rdi:x}, len={rsi})")
        return False  # Log and continue automatically without pausing

gdb.execute("set pagination off")
EntryProbe("*0x555555555249")
gdb.execute("run < input.bin")
```

For post-mortem crashes in a lab shell, enable core dumps with `ulimit -c unlimited`, trigger the crash once, and load `gdb -q ./challenge core` followed by `bt` and `x/16gx $rsp` to inspect the exact faulting registers after the fact.

---

## Thanks for reading!

May your breakpoints hit on the first try — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
