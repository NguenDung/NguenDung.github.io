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
readingTime: 6
---

Run a modern `gcc`-compiled ELF binary twice outside a debugger and watch a printed pointer inside `main`: `0x561a9c401249` on the first run, `0x55f821e81249` on the second. Yet the lower three hex nibbles—`249`—never move. That page-aligned shift is the signature of a Position-Independent Executable (**PIE**) under Linux ASLR, and **picoCTF 2025 — PIE Time** strips the distraction down to its purest form: given one leaked code address at startup, compute the exact runtime location of `win()` before redirecting control flow.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## How `ET_DYN` Executables Differ From Fixed-Base Binaries

Historically, Linux executables compiled without `-fPIE` used `e_type = ET_EXEC` in the ELF header, pinning `.text` to a fixed virtual address such as `0x400000`. Even when ASLR randomized the stack, heap, and shared libraries (`libc.so.6`), an attacker could hardcode gadget or `win()` addresses straight from `objdump` because the main executable never moved.

PIE changes `e_type` to `ET_DYN`—the exact same ELF type used by shared libraries—and instructs the compiler to emit RIP-relative instructions (`lea rdi, [rip + disp32]`, `call rel32`) instead of absolute 64-bit addresses. In **PIE Time**, the `vuln` binary leaks the runtime address of `main` at startup and invites you to enter a hexadecimal function pointer to execute. Hardcoding a static offset fails with `SIGSEGV`, whereas subtracting the static offset of `main` recovers the randomized base for the entire binary.

---

## Inspecting ELF Headers, Segments, and Symbol Offsets

Before attaching a debugger, inspect the binary's mitigation flags, ELF header, `PT_LOAD` segments, and unstripped symbols on disk:

```bash
file ./vuln
checksec --file=./vuln
readelf -h ./vuln | grep -E 'Type:|Entry point'
readelf -lW ./vuln | grep LOAD
nm -n ./vuln | grep -E ' (main|win)$'
```

```text
./vuln: ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, not stripped

Arch:     amd64-64-little
RELRO:    Full RELRO
Stack:    Canary found
NX:       NX enabled
PIE:      PIE enabled

  Type:                              DYN (Position-Independent Executable file)
  Entry point address:               0x1060

0000000000001249 T main
000000000000136a T win
```

Look closely at what `nm` and `readelf` tell you (these offsets are illustrative; always read your own binary):

- Every symbol address reported by `nm` is an **unrelocated virtual offset** relative to base `0x0000000000000000`.
- `readelf -lW` shows the `PT_LOAD` program headers (`.rodata`, `.text`, `.data`) with `VirtAddr` starting at `0x0`. The Linux kernel maps all `PT_LOAD` segments together as a single contiguous slide rather than scattering individual functions.

```text
Disk ELF (ET_DYN, base 0x0)          Runtime Process Memory (ASLR active)
┌──────────────────────────┐         ┌──────────────────────────────────┐
│ 0x0000 : ELF Header      │ ──────► │ pie_base + 0x0000 (0x561a9c400000│
│ ...                      │         │ ...              always ...000!) │
│ 0x1249 : main()          │ ──────► │ pie_base + 0x1249 (leaked!)      │
│ 0x136a : win()           │ ──────► │ pie_base + 0x136a (target)       │
└──────────────────────────┘         └──────────────────────────────────┘
   delta = 0x136a - 0x1249 = 0x121      same delta = 0x121 (289 bytes)
```

---

## Kernel ASLR Granularity & Verifying the Slide in GDB

When `execve()` loads an `ET_DYN` binary with `/proc/sys/kernel/randomize_va_space` set to `2` (full ASLR), the kernel picks a random `pie_base` aligned to the MMU page size (`4 KiB = 0x1000` on x86-64). Because `pie_base` is a multiple of `0x1000`, its bottom 12 bits are always zero (`0x...000`).

Inside `gdb`, ASLR is disabled by default (`set disable-randomization on`), placing `pie_base` predictably at `0x555555554000`:

```gdb
gdb -q ./vuln
(gdb) start
Temporary breakpoint 1, 0x0000555555555249 in main ()
(gdb) info proc mappings
...
      0x555555554000     0x555555555000     0x1000        0x0  r--p   /home/ctf/vuln
      0x555555555000     0x555555556000     0x1000     0x1000  r-xp   /home/ctf/vuln
(gdb) print &win
$1 = (<text variable, no debug info> *) 0x55555555536a <win>
(gdb) print (long)&win - (long)&main
$2 = 289
```

Notice the `info proc mappings` output: the first `r--p` segment starts at `0x555555554000`, and the executable `r-xp` segment starts at `0x555555555000`. If you turn randomization back on inside GDB (`set disable-randomization off`), every `run` picks a fresh `pie_base`, yet `(long)&win - (long)&main` remains `289` (`0x121`) bytes every single time.

---

## Relative Arithmetic & Common Exploit Pitfalls

With a single leaked code pointer `leaked_main` from the same binary image, finding `win` takes two subtractions/additions:

$$\text{pie\_base} = \text{leaked\_main} - \text{elf.symbols}[\text{"main"}]$$
$$\text{win\_addr} = \text{pie\_base} + \text{elf.symbols}[\text{"win"}]$$

Here is a clean verification script with `pwntools` that guards against misaligned leaks before sending anything over the wire:

```python
from pwn import ELF

elf = ELF("./vuln", checksec=False)

# Runtime address printed by the challenge binary
leaked_main = 0x561A9C401249

pie_base = leaked_main - elf.symbols["main"]
assert (pie_base & 0xFFF) == 0, f"Misaligned PIE base: {hex(pie_base)} — verify binary/symbol!"

win_addr = pie_base + elf.symbols["win"]
print(f"PIE base : {hex(pie_base)}")
print(f"main     : {hex(leaked_main)}")
print(f"win      : {hex(win_addr)}")
print(f"delta    : {hex(elf.symbols['win'] - elf.symbols['main'])}")
```

Three subtle traps show up in real-world binary auditing when doing this math:

1. **Wrong binary version:** If the remote server runs a binary compiled with a different compiler version or optimization flag (`-O2` vs `-O0`), `elf.symbols["main"]` won't match—causing `(pie_base & 0xFFF) != 0` immediately.
2. **Module confusion:** Leaking a `main` pointer only defeats ASLR for the main executable (`./vuln`), *not* for `libc.so.6` or the stack. Each shared object gets its own ASLR base from `mmap()`; defeating `libc` ASLR separately requires leaking a GOT pointer or a `libc` stack return address.
3. **Stripped binaries:** If `win` isn't in `.symtab` (`stripped` output from `file`), `nm` shows nothing—you have to locate the function's `.text` offset manually via `objdump -d` or Ghidra/radare2 and subtract the offset of `main` (found via `__libc_start_main` argument in `_start`).

---

## Defense in Depth: Why PIE Alone Is Never Enough

PIE + ASLR only blocks blind jumps; a single format-string bug (`printf(user_input)`), uninitialized stack read, or verbose crash log collapses the randomization for the whole module. Hardening production C/C++ services requires stacking mitigations:

- **Enforce full toolchain hardening:** Compile with `-fPIE -pie -fstack-protector-strong -D_FORTIFY_SOURCE=3 -Wl,-z,relro,-z,now` so GOT entries are read-only before `main` runs (`Full RELRO`) and buffer bounds checks are active.
- **Pair ASLR with Control-Flow Integrity (CFI):** Enable hardware-backed forward/backward-edge CFI such as Intel CET (`-fcf-protection=full` for Indirect Branch Tracking + Shadow Stack) or ARM64 Pointer Authentication (PAC) + BTI, or compiler-level Clang CFI (`-fsanitize=cfi`), so knowing `win()`'s address doesn't allow hijacking arbitrary indirect calls.
- **Eliminate pointer leaks & audit releases:** Strip debug diagnostics, keep `/proc/sys/kernel/kptr_restrict=2` and `dmesg_restrict=1` on hosts, and verify release artifacts in CI:

```bash
gcc -O2 -fPIE -pie -fstack-protector-strong -D_FORTIFY_SOURCE=3 \
  -fcf-protection=full -Wl,-z,relro,-z,now vuln.c -o vuln_hardened
checksec --file=./vuln_hardened
```

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
