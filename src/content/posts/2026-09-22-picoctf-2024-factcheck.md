---
title: "picoCTF 2024 — FactCheck"
description: "Reverse engineering walkthrough for picoCTF 2024 FactCheck: using GDB dynamic analysis and Ghidra to inspect a dynamically constructed C++ string in memory."
pubDate: "2026-01-08"
slug: "picoctf-2024-factcheck"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 18
difficulty: "Intermediate"
tags: ["picoctf", "reverse-engineering", "gdb", "ghidra", "elf-internals", "x86-64", "threat-hunting"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 4
---

# picoCTF 2024 — FactCheck

Halloo **SuiiKawaii** dessu!! Today we're diving into a super clean **picoCTF 2024** Reverse Engineering puzzle — **FactCheck** — showing why **dynamic debugging in GDB** beats manually tracing 40 branches by hand!

![Suisei RE](/assets/images/re/sui.gif)

## Task

> *"This binary is putting together some important piece of information... Can you uncover that information?"*

You download a 64-bit Linux ELF executable named **`bin`**. Running `./bin` prints nothing and exits immediately — because it builds the flag string internally in memory without ever calling `printf()` or `puts()`!

---

## A little bit of Theory

When a compiled C++ binary constructs a `std::string` piece-by-piece using conditional appends:
- Static `strings bin` only sees disconnected single-character literals or partial fragments, **not** the assembled flag.
- Instead of manually evaluating every `if` condition in Ghidra, you can load the binary into **GDB**, place a breakpoint right **before `main` cleans up (`~basic_string`) and returns**, and read the already-assembled string straight out of memory!

---

## Solution

### 1. Triage the binary

```bash
file bin
# bin: ELF 64-bit LSB pie executable, x86-64, dynamically linked, not stripped

nm bin | grep -i main
```

Even better — because it's compiled with C++ `std::string` operations, let's check disassembly in GDB!

### 2. Inspect `main` dynamically in GDB

```bash
gdb -q ./bin
(gdb) disassemble main
```

Scroll to the bottom of `main` right before the destructor calls (`std::__cxx11::basic_string::~basic_string`) and set a breakpoint right after the final `operator+=` append:

```gdb
(gdb) b *(main + <offset_before_cleanup>)
(gdb) run
```

When execution pauses right before the string is destroyed, inspect the local `std::string` object on the stack (or inspect memory around `$rbp - 0x...` / search heap/stack memory for `picoCTF{`):

```gdb
# Search stack and heap mappings for the constructed flag prefix!
(gdb) info proc mappings
(gdb) find /s <start_addr>, <end_addr>, "picoCTF{"
(gdb) x/s <matched_address>
# "picoCTF{w3lc0m3_t0_th3_...}"
```

*(If you use **pwndbg** or **GEF**, `search picoCTF{` finds the exact address across every mapped memory region in one single command!)*

### 3. Alternative: Static Check in Ghidra

Opening `bin` in **Ghidra** shows `main()` initializes a base prefix string (`picoCTF{...`) and appends individual characters based on simple constant comparisons (like `if (local_var < 'B')`). Tracing the true branches manually yields the exact same flag — and cross-checking with GDB guarantees 0 human-error typos!

---

## Troubleshooting & Defense

- **PIE binary address confusion?** In GDB, `start` automatically launches and stops at `main` after PIE relocation, so `b *main+offset` or `search picoCTF{` works reliably every time.
- **Note for developers:** Client-side obfuscation or building secrets dynamically on the stack/heap never hides them from a debugger — never embed secrets in binaries shipped to end users.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
