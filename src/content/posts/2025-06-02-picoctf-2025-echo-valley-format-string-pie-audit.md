---
title: "picoCTF 2025 — Echo Valley: PIE Base Calculations & Format Hardening"
description: "Calculating ELF symbol offsets under PIE and enforcing constant format strings — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-06-25"
slug: "picoctf-2025-echo-valley-format-string-pie-audit"
category: "Pwn"
series: "picoctf"
seriesOrder: 52
difficulty: "Intermediate"
tags: ["picoctf", "pwn", "format-string", "mitigations"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 6
---

Running `checksec` on a modern ELF and seeing green across every row—`Full RELRO`, `Stack Canary`, `NX`, and `PIE`—creates a dangerous sense of safety. None of those four mitigations prevent a single unguarded `printf(buf)` call from reading arbitrary stack frames or writing directly to pointers already sitting on the stack.

That exact gap is what makes **picoCTF 2025 — Echo Valley** (written up here from my lab audit by **SuiiKawaii**) such a sharp case study. Instead of brute-forcing addresses or overflowing buffers, we measure how ELF protections interact with a format string vulnerability, verify PIE base recovery from a leaked return pointer, and lock down the C source at compile time.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## Why Full Mitigations Don't Stop Format Strings

When C code passes user-controlled memory as the format template (`printf(input)`) instead of an argument (`printf("%s", input)`), `vfprintf` parses every `%` specifier inside `input` as a live formatting directive. Each standard ELF mitigation fails to block this for a different architectural reason:

- **NX (No-Execute):** Blocks running shellcode on the stack or heap, but does nothing when execution redirects to existing `.text` functions such as `print_flag`.
- **Stack Canary:** Protects the saved `RBP` and return `RIP` against *contiguous* buffer overflows (`gets`, `strcpy`). A format string write (`%hn`) jumps straight to a target stack slot without overwriting the canary word in between.
- **Full RELRO:** Resolves all symbols at load time (`DT_BIND_NOW`) and maps `.got.plt` read-only (`PT_GNU_RELRO`), blocking classic GOT hijacking—which simply shifts attention to stack-resident return addresses.
- **PIE (Position Independent Executable):** Compiles the binary as `ET_DYN` so the kernel randomizes its base address on every `execve`. However, every *relative offset* inside `.text` stays fixed across runs, meaning a single leaked code pointer collapses ASLR for the whole binary.

---

## Auditing Protections & Static ELF Offsets

Start by verifying the ELF type, segment permissions, and symbol offsets before attaching a debugger:

```bash
checksec --file=./valley
# Arch: amd64-64-little | Full RELRO | Canary found | NX enabled | PIE enabled

readelf -h ./valley | grep -E "Type:|Entry"
# Type: DYN (Position-Independent Executable file)

nm -n ./valley | grep -E "print_flag|echo_valley|main"
# 0000000000001269 T print_flag
# 0000000000001300 T echo_valley
# 000000000000140a T main

objdump -d -M intel ./valley | grep -A 10 "<main>:"
```

Inspecting `<main>:` confirms the exact return instruction offset immediately after `call echo_valley` (for instance, `0x141f` relative to base `0x0`). Keep that static offset handy: every randomized run adds the exact same delta onto `pie_base`.

---

## x86-64 Stack Layout & PIE Base Recovery

Under the **x86-64 System V ABI**, `printf(fmt, ...)` consumes its first five variadic arguments from registers (`RSI`, `RDX`, `RCX`, `R8`, `R9`) before walking upwards along `$RSP` starting at positional parameter `%6$p`:

```text
  Register / Stack Slot       Format Index     Contents During printf(buf)
  ---------------------------------------------------------------------------
  RSI, RDX, RCX, R8, R9       %1$p .. %5$p     Unrelated caller / scratch regs
  [RSP + 0x00]                %6$p             Top of stack (local buffer start)
   ...                        ...              Local vars & input buffer bytes
  [RSP + 0x88]                %20$p            Saved RBP / stack pointer
  [RSP + 0x90]                %21$p            Saved RIP -> main + 0x15 (0x...41f)
```

Notice why testing in GDB (`pwndbg`) clarifies the math immediately:

```text
pwndbg> b *echo_valley+0x8e   # Break right on call printf@plt
pwndbg> r <<< "%20\$p.%21\$p"
pwndbg> x/22gx $rsp
0x7fffffffe180: 0x252e702430322500  0x0000000000702431
...
0x7fffffffe218: 0x000055555555541f  <- Saved RIP inside main
pwndbg> vmmap valley
    0x555555554000     0x555555555000 r--p     1000      0 /lab/valley
```

Subtracting the static return offset (`0x141f`) from the leaked runtime pointer (`0x55555555541f`) yields `0x555555554000`. Because ELF load segments align on 4 KiB virtual memory pages, a valid PIE base must satisfy `pie_base & 0xfff == 0`. That bitmask assertion catches wrong stack-slot guesses immediately:

```python
from pwn import context, ELF, process

context.binary = elf = ELF("./valley", checksec=False)

def verify_pie_leak(slot: int, return_insn_offset: int) -> None:
    io = process(elf.path)
    io.recvuntil(b"Shouting:")
    io.sendline(f"%{slot}$p".encode())
    line = io.recvline_contains(b"0x")
    leaked_rip = int(line.strip().split()[-1], 16)

    pie_base = leaked_rip - return_insn_offset
    assert pie_base & 0xfff == 0, f"Misaligned PIE base: {hex(pie_base)}"

    elf.address = pie_base
    print(f"Leaked RIP : {hex(leaked_rip)}")
    print(f"PIE Base   : {hex(elf.address)}")
    print(f"print_flag : {hex(elf.symbols['print_flag'])}")
    io.close()

verify_pie_leak(slot=21, return_insn_offset=0x141F)
```

---

## How Positional Parameters & Two-Stage Stack Writes Work

Under the hood, glibc's `vfprintf` behaves differently the moment it encounters a positional specifier like `%21$p`. Instead of reading variadic arguments sequentially, it parses the entire format string in a first pass to build an argument-type table (`args_type[]`) up to the highest requested index, pulls register slots `1..5`, and walks the stack for slots `6..N`. That is why leaking `%21$p` does not require printing twenty noisy `%p` values beforehand—and also why supplying an absurd positional index can trigger out-of-bounds stack reads or `SIGSEGV`.

In a full control-flow audit, recovering the PIE base is step one; step two relies on leaking a stack pointer (such as `%20$p`, the caller's saved `RBP`) so you can compute the exact runtime address of the stack slot holding saved `RIP`. Because ASLR maps the binary's `.text` segment on a 4 KiB boundary while `print_flag` (`+0x1269`) and `main+0x15` (`+0x141f`) reside inside the same 64 KiB window, their upper 48 bits match identically. Only the lowest 16 bits differ—meaning a single 2-byte `%hn` write (printing `0x1269` characters before `%<target_slot>$hn`, rather than billions of bytes for an 8-byte `%n`) cleanly swaps the lower two bytes of saved `RIP` without touching the stack canary or needing a full 64-bit write.

---

## Subtle Failure Modes in Format Auditing

Three real-world nuances frequently trip up engineers during format-string audits and verification:

1. **Output buffering & input truncation:** If `fgets` caps input at 64 or 100 bytes, packing multiple `%<width>c%<slot>$hn` stages alongside trailing 8-byte pointers requires tight byte budgeting. Using `%c` width specifiers (`%4713c` instead of literal spaces) prints thousands of bytes while consuming only a few bytes of input buffer.
2. **Null-byte truncation in 64-bit payloads:** Canonical x86-64 user-space addresses (`0x00007fff...`) begin with two leading zero bytes in memory. Placing a target address *before* format specifiers causes `printf` to stop scanning at `\x00`; any real payload must place the format string first and pad out to an 8-byte boundary before appending target pointers.
3. **glibc `_FORTIFY_SOURCE` enforcement:** When compiled with `-D_FORTIFY_SOURCE=2` (or `3`) and `-O2`, glibc routes `printf` to `__printf_chk(1, ...)`. At runtime, `vfprintf` inspects whether the format string resides in read-only memory; if a writable heap or stack format string contains `%n`, glibc aborts immediately with `*** %n in writable segment detected ***`.

---

## Enforcing Constant Format Strings & CI Gates

The root-cause fix is trivial: never treat untrusted buffers as format templates.

```c
/* Vulnerable: buffer parsed as formatting directives */
// printf(buf);

/* Hardened: fixed literal format, or bypass printf altogether */
printf("%s", buf);
fputs(buf, stdout);
```

Notice the compiler distinction too: `-Wformat-security` only flags non-literal format strings that have **no extra arguments** (like `printf(buf)`), whereas `-Wformat-nonliteral` (included under `-Wformat=2`) catches dynamic format pointers even when additional arguments are supplied (like `snprintf(dst, n, user_fmt, val)`). For logging wrappers or custom formatters, use `fputs`, `fwrite`, or structured JSON loggers that never interpret user strings as formatting templates, and enforce both compiler and static-analysis gates in CI:

```bash
# Promote non-literal format strings to hard compile errors + runtime %n protection
gcc -O2 -Wall -Wextra -Wformat=2 -Werror=format-security \
    -fstack-protector-strong -D_FORTIFY_SOURCE=3 \
    -fPIE -pie -Wl,-z,relro,-z,now -o valley_hardened valley.c

# Static scan C repositories in CI for non-constant printf-family calls
semgrep --config "r/c.lang.security.audit.format-string" ./src/
```

For production detection, monitor `journald` / `auditd` and crash telemetry for `*** %n in writable segment detected ***` or unexpected `SIGABRT` spikes inside fortified C/C++ daemons—they are near-zero-false-positive indicators that someone probed a format string bug at runtime.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)
