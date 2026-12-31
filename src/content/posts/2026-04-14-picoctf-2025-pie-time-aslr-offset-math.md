---
title: "picoCTF 2025 — PIE Time: Understanding Position-Independent Executables"
description: "Calculating relative symbol offsets inside PIE binaries and why info-leaks defeat ASLR unless paired with CFI and memory safety."
pubDate: "2026-05-12"
slug: "picoctf-2025-pie-time-aslr-offset-math"
category: "Pwn"
series: "picoctf"
seriesOrder: 43
difficulty: "Intermediate"
tags: ["picoctf","pwn","mitigations","elf-internals","gdb"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Binary exploitation gets way cleaner once you stop guessing addresses and start treating virtual memory like simple offset arithmetic. In **picoCTF 2025 — PIE Time**, we examine how Position-Independent Executables (PIE) interact with ASLR and why a single leaked code pointer collapses the entire layout randomization.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Challenge Context

The `vuln` binary gives us a classic diagnostic primitive: at startup, it prints the runtime address of `main` and then prompts for a hexadecimal address to jump to (or call via function pointer) so we can redirect execution to a hidden `win()` function.

Because the binary is compiled with **PIE** enabled, hardcoding the address of `win()` fails on every run. The Linux kernel maps the executable's segments at a different base address per process execution. However, randomization operates at the **segment/image base** granularity—not per function.

---

## Inspecting ELF Protections & Static Offsets

Before launching a debugger, inspect the ELF header, binary mitigations, and symbol table on disk:

```bash
file ./vuln
checksec --file=./vuln
nm -n ./vuln | grep -E ' (main|win)$'
```

```text
./vuln: ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, not stripped

Arch:     amd64-64-little
RELRO:    Full RELRO
Stack:    Canary found
NX:       NX enabled
PIE:      PIE enabled

0000000000001249 T main
000000000000136a T win
```

Notice two crucial facts from `file` and `nm`:
1. `ELF 64-bit LSB pie executable` corresponds to `ET_DYN` in the ELF header (`e_type`), meaning the kernel treats the binary like a relocatable shared object rather than a fixed-address `ET_EXEC` binary (`0x400000`).
2. Inside the unlinked virtual layout on disk, `main` sits at offset `0x1249` and `win` sits at `0x136a` (illustrative offsets—always verify against your exact binary with `nm` or `objdump -d`).

---

## How PIE and ASLR Interact at Runtime

When `execve()` loads a PIE binary with ASLR active (`/proc/sys/kernel/randomize_va_space == 2`), the kernel picks a random page-aligned base address—always ending in `0x000` on 4 KiB x86-64 pages—and shifts every `PT_LOAD` segment together by that exact base.

We can verify this directly inside `gdb` across two executions:

```gdb
gdb -q ./vuln
(gdb) start
Temporary breakpoint 1, 0x0000555555555249 in main ()
(gdb) info symbol win
win in section .text of /home/ctf/vuln
(gdb) print &win
$1 = (<text variable, no debug info> *) 0x55555555536a <win>
(gdb) print (long)&win - (long)&main
$2 = 289
```

In `gdb` (which disables ASLR by default), `pie_base` is `0x555555554000`, so `main` lands at `0x555555554000 + 0x1249`. On the remote server with ASLR turned on, `pie_base` might be `0x561a9c400000` on run #1 and `0x55f821e80000` on run #2—yet `(uintptr_t)win - (uintptr_t)main` remains `0x121` (`289` bytes) every single time.

---

## Deriving the Target Address from a Leaked Pointer

Given any runtime code pointer inside the same ELF module—here `leaked_main`—recovering `win` takes two lines of arithmetic:

$$\text{pie\_base} = \text{leaked\_main} - \text{elf.symbols}[\text{"main"}]$$
$$\text{win\_addr} = \text{pie\_base} + \text{elf.symbols}[\text{"win"}]$$

Here is a clean Python verification script using `pwntools` that also validates page alignment on `pie_base` before computing the target:

```python
from pwn import ELF

elf = ELF("./vuln", checksec=False)

# Example runtime address leaked by the binary banner
leaked_main = 0x561A9C401249

pie_base = leaked_main - elf.symbols["main"]
assert (pie_base & 0xFFF) == 0, f"Misaligned PIE base: {hex(pie_base)} — check ELF offset!"

win_addr = pie_base + elf.symbols["win"]
print(f"PIE base : {hex(pie_base)}")
print(f"main     : {hex(leaked_main)}")
print(f"win      : {hex(win_addr)}")
print(f"delta    : {hex(elf.symbols['win'] - elf.symbols['main'])}")
```

That `assert (pie_base & 0xFFF) == 0` sanity check is a lifesaver in real CTFs and exploit development: if you subtracted the wrong symbol or misparsed the leak, the low 12 bits will almost never equal `0x000`.

---

## Hardening Binaries Beyond ASLR

PIE + ASLR raises the bar against blind memory corruption, but it is **never** a standalone security boundary. Any format-string read, uninitialized stack variable, or diagnostic pointer print leaks the slide and neutralizes ASLR for the entire module:

- **Eliminate pointer leaks:** Never expose `%p` format specifiers, raw stack dumps, or object addresses in user-facing logs or HTTP responses.
- **Pair PIE with Control-Flow Integrity (CFI):** Hardware features like Intel CET (`-fcf-protection=full`) and ARM Pointer Authentication (PAC), or compiler-level Clang CFI, restrict indirect calls/jumps to valid function signatures even if an attacker knows `win`'s address.
- **Enable full binary hardening:** Compile C/C++ targets with `-fPIE -pie -fstack-protector-strong -D_FORTIFY_SOURCE=3 -Wl,-z,relro,-z,now`, and prefer memory-safe languages for untrusted input parsers.

```bash
gcc -O2 -fPIE -pie -fstack-protector-strong -D_FORTIFY_SOURCE=3 \
  -fcf-protection=full -Wl,-z,relro,-z,now vuln.c -o vuln_hardened
```

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
