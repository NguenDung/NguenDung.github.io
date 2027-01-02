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
readingTime: 6
---

# picoCTF 2024 — FactCheck

Running `strings` on a reverse-engineering target and coming up empty usually means one of two things: the binary is packed, or it assembles the sensitive string dynamically on the stack or heap before tearing it down. **picoCTF 2024 — FactCheck** falls squarely into the second camp. Instead of hand-evaluating dozens of conditional branches in a decompiler, you can let the CPU execute the logic natively, catch execution right before `std::string` destructs, and read the finished buffer out of memory.

![Suisei RE](/assets/images/picoctf/suisei-8.gif)

---

## Silent Execution & Fragmented Literals

> *"This binary is putting together some important piece of information... Can you uncover that information?"*

You receive a 64-bit Linux ELF binary named `bin`. Running `./bin` exits silently with status `0` and zero stdout because the program builds its secret inside a local C++ `std::string` without ever invoking `puts`, `printf`, or `std::cout`.

Before opening a debugger or Ghidra, establish the binary's architecture, linking, and symbol state:

```bash
file bin
# bin: ELF 64-bit LSB pie executable, x86-64, dynamically linked, not stripped

readelf -h bin | grep -E 'Type:|Entry'
nm -C bin | grep -E 'main|basic_string' | head -n 15
```

Because `bin` is **not stripped**, demangled C++ symbols (`nm -C`) immediately confirm heavy use of `std::__cxx11::basic_string<char>` constructors and `operator+=`. Running `strings bin` only surfaces single-character fragments or the initial `"picoCTF{"` literal—never the finished string, because the remaining characters are appended conditionally at runtime.

---

## How `libstdc++` Lays Out `std::string` in Memory

Understanding GNU `libstdc++`'s C++11 `basic_string` ABI turns memory inspection from guesswork into a deterministic lookup. On x86-64 Linux, every `std::__cxx11::basic_string` object occupies **32 bytes** and uses **Small String Optimization (SSO)**:

```text
std::__cxx11::basic_string (32 bytes on x86-64)
┌────────────┬──────────────────────────────────────────────────────┐
│ +0x00 (8B) │ _M_dataplus._M_p ──> points to +0x10 (if len <= 15)  │
│            │                      OR heap chunk (if len > 15)     │
├────────────┼──────────────────────────────────────────────────────┤
│ +0x08 (8B) │ _M_string_length (current byte count)                │
├────────────┼──────────────────────────────────────────────────────┤
│ +0x10 (16B)│ Union:                                               │
│            │   [SSO]  char _M_local_buf[16]  (inline text + '\0') │
│            │   [Heap] size_t _M_allocated_capacity (8B)           │
└────────────┴──────────────────────────────────────────────────────┘
```

Notice what this guarantees:
- Regardless of whether the assembled flag is short (inline SSO buffer on the stack) or longer than 15 bytes (heap-allocated via `operator new` inside `operator+=`), **`*(char**)obj_addr` at offset `+0x00` always points directly to the null-terminated character array**.
- When `main` finishes building the string and calls `std::__cxx11::basic_string::~basic_string()`, the System V AMD64 calling convention passes that exact object address (`this`) in **`$rdi`**.

---

## Dynamic Extraction in GDB

Load the binary into GDB. Because `bin` is a Position-Independent Executable (**PIE**), its virtual base address is randomized by ASLR at runtime (or relocated to `0x555555554000` inside GDB once started). Using `start` resolves relocation automatically and pauses at `main`'s prologue:

```bash
gdb -q ./bin
(gdb) start
(gdb) disassemble main
```

Scroll to the epilogue of `main`, right after the final conditional `operator+=` call and just before the destructor sequence (`call ... basic_string<...>::~basic_string()`). Set a breakpoint at that destructor call (or the instruction immediately preceding it):

```gdb
(gdb) b *(main + <offset_before_destructor>)
(gdb) continue
```

Once paused, you have two fast ways to extract the assembled string:

1. **Follow the `this` pointer directly:** If you stopped right at the `call ~basic_string` instruction, `$rdi` already holds the `std::string` struct address. Dereferencing `*(char**)$rdi` prints the assembled buffer directly:
   ```gdb
   (gdb) x/s *(char**)$rdi
   # "picoCTF{w3lc0m3_t0_th3_...}"
   ```
2. **Scan mapped memory:** If you stopped slightly earlier in the epilogue (or there are multiple temporary strings), inspect process mappings and search for the known prefix across stack and heap:
   ```gdb
   (gdb) info proc mappings
   (gdb) find /b <heap_or_stack_start>, <heap_or_stack_end>, "picoCTF{"
   (gdb) x/s <matched_address>
   ```
   *(With `pwndbg` or `GEF` loaded, `search picoCTF{` scans all readable segments—stack, heap, `.rodata`—in one command.)*

---

## Cross-Checking Static Control Flow in Ghidra

Dynamic analysis gives you the runtime output in seconds, while **Ghidra** confirms *why* that output was produced and guards against false positives (such as decoy strings built before a failed check). Opening `bin` in Ghidra's Decompiler view shows `main()` initializing a base `std::string` and stepping through a chain of comparisons (e.g., comparing stack characters against constant thresholds like `< 'B'` before calling `operator+=`).

Keep two subtle failure modes in mind when comparing static and dynamic views:
- **Multiple `std::string` objects:** `main` often constructs helper strings (for single-character comparisons or temporary concatenations) that get destroyed earlier in the function. Breaking on the *first* `~basic_string` call instead of the *final* one before `return 0` will show only a fragment. Always inspect the destructor right before `main` returns, or inspect the `std::string` whose `_M_string_length` (`+0x08`) is longest.
- **Compiler optimization effects:** Unoptimized binaries (`-O0`) emit predictable stack offsets and sequential `operator+=` calls, whereas `-O2` builds may inline small appends, fold constant branches at compile time, or eliminate unused local strings completely via dead-store elimination.

---

## Hardening & Binary Secret Detection

FactCheck illustrates a foundational rule of software security: **any secret constructed inside client-side code belongs to the user running the binary**. Split literals, stack-constructed strings, and XOR-decoded arrays merely add friction to `strings`; a debugger reading memory before destructor cleanup recovers the plaintext with zero effort.

In real engineering and threat-hunting pipelines:
- **Keep secrets server-side:** Never ship API keys, license validation keys, or proprietary tokens in compiled desktop/mobile binaries or WASM bundles. Issue short-lived scoped tokens from an authenticated backend instead.
- **Audit binaries in CI:** Run automated secret scanners and YARA rules against release artifacts (`objdump -d` + `strings` + YARA byte-pattern checks) to verify no sensitive prefixes or credential builders slipped into shipped builds.
- **Compiler hygiene for sensitive buffers:** When native code genuinely handles ephemeral secrets (like decryption keys in memory), wipe them with `explicit_bzero()` (or `OPENSSL_cleanse`) rather than relying on `~basic_string()`, which leaves freed heap bytes or SSO stack bytes intact until overwritten.

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/protections/sui.gif)
