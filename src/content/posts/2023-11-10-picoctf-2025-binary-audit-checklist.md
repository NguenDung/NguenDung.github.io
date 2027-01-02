---
title: "picoCTF — Binary & Memory Safety Triage Checklist for New Challenges"
description: "A repeatable 5-step static and dynamic audit flow (file, checksec, strings, Ghidra, GDB) to understand any unfamiliar ELF binary cleanly."
pubDate: "2023-12-13"
slug: "picoctf-2025-binary-audit-checklist"
category: "Pwn"
series: "picoctf"
seriesOrder: 38
difficulty: "Intermediate"
tags: ["picoctf", "pwn", "gdb", "ghidra", "mitigations", "threat-hunting"]
featured: false
comments: true
readingTime: 7
---

Dropping straight into `gdb` on an unfamiliar ELF binary before inspecting its headers and mitigations is like trying to debug a crash dump without knowing the CPU architecture—you burn twenty minutes stepping through `_dl_runtime_resolve` or wondering why your hardcoded breakpoints vanish on the next run. A structured five-minute intake pass turns raw machine code into a clear attack-surface map before you write a single line of exploit or patch code, whether you are triaging a picoCTF Pwn task or reviewing a native vendor daemon.

![Suisei Intro](/assets/images/wsl/hi.gif)

---

## Five-Stage Binary Intake Flow

Before touching a debugger, nail down four baseline facts: ABI and linkage, active binary mitigations, external input sinks, and buffer/lifetime assumptions.

```text
  [1] ABI, Linkage & Segments    file / readelf -h -l -d / ldd
               |
  [2] Exploit Mitigations        checksec / readelf -l (GNU_STACK, GNU_RELRO)
               |
  [3] Symbols & Runtime Calls    strings -tx / readelf --dyn-syms / ltrace / strace
               |
  [4] Sink-to-Source Audit       Ghidra (stack frames, signedness, heap lifetimes)
               |
  [5] Live State Verification    gdb + pwndbg (vmmap, got, canary, telescope)
```

---

## Stage 1 & 2: ELF Segments, Dynamic Linking & Mitigations

Begin every binary review in the shell using `file`, `checksec`, and `readelf` so you see both the high-level flags and the underlying ELF program headers:

```bash
$ file ./vuln
./vuln: ELF 64-bit LSB executable, x86-64, version 1 (SYSV), dynamically linked,
interpreter /lib64/ld-linux-x86-64.so.2, not stripped

$ checksec --file=./vuln
RELRO           STACK CANARY      NX            PIE             RPATH      RUNPATH
Partial RELRO   No canary found   NX enabled    No PIE          No RPATH   No RUNPATH

$ readelf -lW ./vuln | grep -E "INTERP|GNU_STACK|GNU_RELRO"
$ readelf -d ./vuln | grep -E "NEEDED|BIND_NOW|FLAGS|RUNPATH"
 0x0000000000000001 (NEEDED)             Shared library: [libc.so.6]
```

Reading `checksec` alongside `readelf` shows *why* each mitigation behaves the way it does at load time:

- **`No PIE` (`ET_EXEC`) vs. `PIE enabled` (`ET_DYN`):** Non-PIE executables map `.text`, `.rodata`, and `.got.plt` at fixed virtual addresses (typically `0x400000`). PIE binaries compile as `ET_DYN` shared objects with a `PT_INTERP` header, letting the kernel randomize the base image load address on every `execve()`—meaning you need an info leak (pointer on the stack or format string) before referencing code or GOT addresses.
- **`Partial RELRO` vs. `Full RELRO`:** With Partial RELRO (`PT_GNU_RELRO` without `BIND_NOW`), `.init_array`, `.fini_array`, and `.got` become read-only after startup, while `.got.plt` stays `rw-` so `ld-linux` can lazily patch function pointers on first invocation. Under lazy binding, the very first call to `printf@plt` jumps through `.got.plt` back into a PLT stub that pushes a relocation index and invokes `_dl_runtime_resolve` to write the real `libc` address into `.got.plt`—which is why any arbitrary write primitive can overwrite a `.got.plt` slot to hijack subsequent calls. Full RELRO (`DF_BIND_NOW` / `DF_1_NOW` in `readelf -d`) resolves every dynamic symbol up front before `main()` runs and remaps the entire GOT `r--`, shutting down classic GOT overwrites completely.
- **`No canary found` vs. `Canary found`:** GCC emits a prologue/epilogue check that copies a random per-process word from `fs:0x28` (x86-64) onto the stack right above saved `rbp` and verifies it before `ret` (`__stack_chk_fail`). Canaries stop contiguous linear stack overflows from hijacking `rip` silently, yet offer **zero** protection against format-string leaks, out-of-bounds array indexing that jumps over the canary, or heap metadata corruption.
- **`NX enabled` (`PT_GNU_STACK` = `RW`):** Without `RWE` on `PT_GNU_STACK`, writable stack and heap mappings lack the `PROT_EXEC` bit, forcing control-flow hijacks to reuse existing executable gadgets (ret2libc / ROP) rather than executing injected shellcode directly.

Also check whether the binary is **stripped** or **statically linked**: static binaries compile `libc` straight into `.text` (often reporting `No PIE` and inflating `strings` output with hundreds of allocator strings), whereas stripped dynamic binaries delete `.symtab` while leaving `.dynsym` intact—so `readelf --dyn-syms ./vuln` still lists every imported `libc` sink (`gets`, `strcpy`, `printf`, `malloc`, `system`).

---

## Stage 3 & 4: Tracing Imports & Auditing Sink-to-Source Paths

Before firing up Ghidra, run `strings -tx` (printing hex file offsets) and trace live library calls with `ltrace` or `strace`:

```bash
$ strings -tx ./vuln | grep -iE "flag|admin|password|/bin/sh"
$ ltrace ./vuln <<< "test_input"
$ strace -e trace=read,write,openat,execve ./vuln <<< "test_input"
```

Keep one classic `ltrace` caveat in mind: on binaries built with `Full RELRO` (`-z now`), custom inline `syscall` instructions, or stripped static binaries, `ltrace` misses PLT calls—falling back to `strace` still exposes every kernel boundary (`read`, `openat`, `mprotect`, `execve`).

Inside Ghidra, avoid reading `main()` linearly from line one. Instead, follow cross-references backward from dangerous input and output sinks:

```c
#include <stdio.h>
#include <unistd.h>

void audit_targets(void) {
    char name[64];
    int len = 0;

    // Sink 1: User-controlled format string
    fgets(name, sizeof(name), stdin);
    printf(name); // Missing "%s": %p leaks stack/libc pointers, %n writes memory

    // Sink 2: Signedness mismatch on length validation
    if (scanf("%d", &len) == 1 && len < (int)sizeof(name)) {
        read(STDIN_FILENO, name, (size_t)len); // Negative `len` passes `< 64`, wraps to huge size_t!
    }
}
```

Work through three concrete invariants on every input path:
1. **Stack frame geometry & off-by-one writes:** Check Ghidra's stack frame layout (`local_48` sits at `rbp - 0x40`, meaning 64 bytes to saved `rbp` and 72 bytes to the return address—or 56 bytes to the canary at `rbp - 0x8` if enabled). Watch closely for `buf[64] = '\0'` off-by-one NUL writes that clobber the low byte of saved `rbp` (stack pivoting). For uncontrolled format strings (`printf(buf)`), remember the x86-64 System V ABI passes the first five variadic arguments in `rsi`, `rdx`, `rcx`, `r8`, and `r9` before spilling onto the stack from `%6$p` onward.
2. **Integer promotion & allocation arithmetic:** Flag any signed `int` checked with `if (len < MAX)` before implicit conversion to `size_t` in `read`/`memcpy` (a negative input such as `-1` passes the signed comparison and promotes to `0xffffffffffffffff`), and check `malloc(count * elem_size)` for 32-bit or 64-bit multiplication wraparound that yields a tiny heap buffer for an oversized loop.
3. **Pointer ownership & cleanup paths:** On menu loops or error-handling `goto cleanup` blocks, confirm `free(ptr)` is immediately paired with `ptr = NULL` so stale pointers cannot trigger double-free or use-after-free primitives, especially against glibc's `tcache` per-thread freelist where a single UAF write can corrupt `next` pointers directly.

---

## Stage 5: Live Stack, GOT & Canary Inspection in `pwndbg`

Verify every static assumption against live process memory in `gdb` (`pwndbg` or `gef`):

```bash
$ gdb -q ./vuln
pwndbg> info functions
0x0000000000401176  main
0x0000000000401142  audit_targets

pwndbg> b *audit_targets+34
pwndbg> run < test_input.txt
pwndbg> vmmap
LEGEND: STACK | HEAP | CODE | DATA | WX | RODATA
          0x400000           0x401000 r--p     1000      0 ./vuln
          0x401000           0x402000 r-xp     1000   1000 ./vuln
    0x7ffffffde000     0x7ffffffff000 rw-p    21000      0 [stack]

pwndbg> got
pwndbg> canary
pwndbg> telescope $rsp 12
```

`vmmap` confirms exact segment permissions (`r-xp` vs `rw-p`), `got` shows which `.got.plt` slots remain writable or unresolved, `canary` reads the runtime secret from `fs:0x28`, and `telescope` dumps exact stack distances from `$rsp` to saved `rbp` and `rip`.

---

## Real-World Environment Friction & Release Hardening

Three runtime discrepancies routinely trip people up when moving from local analysis to a remote target or production container:
- **ASLR disabled by default in GDB:** `gdb` turns off ASLR (`set disable-randomization on`), so stack and `libc` addresses look fixed until you run outside the debugger or toggle `set disable-randomization off`.
- **TTY vs. pipe buffering:** Remote challenges behind `socat` or `xinetd` use block buffering on `stdout` unless the binary calls `setvbuf(stdout, NULL, _IONBF, 0)`, which can hide prompts until EOF if you test carelessly.
- **Mismatched `libc` builds:** Always verify exact `libc` offsets against the provided container or library rather than assuming your workstation's `/lib/x86_64-linux-gnu/libc.so.6` matches.

For production C/C++ services, turn the same checklist into automated CI policy and runtime telemetry:

```makefile
CFLAGS := -O2 -Wall -Wextra -Werror -Wformat=2 -Wformat-security \
          -Wconversion -fstack-protector-strong -D_FORTIFY_SOURCE=3 \
          -fPIE -fstack-clash-protection -fcf-protection=full
LDFLAGS := -pie -Wl,-z,relro,-z,now -Wl,-z,noexecstack
```

- **Enforce hardening at build time:** `-D_FORTIFY_SOURCE=3` swaps bounded `memcpy`/`sprintf`/`strcpy` calls for runtime `__*_chk` bounds checks, `-Wformat-security -Werror` refuses unformatted `printf(user_input)` at compile time, and `hardening-check` / `checksec` in CI can reject any release binary missing PIE, Full RELRO, NX, or stack canaries.
- **Fuzz & monitor crash telemetry:** Run `libFuzzer` or `AFL++` harnesses under `-fsanitize=address,undefined` before shipping parsers, and watch `auditd` / `systemd-coredump` alerts in production for repeated `SIGSEGV` or `SIGABRT` crashes (`__stack_chk_fail` or `FORTIFY_SOURCE` aborts), which frequently indicate active memory-corruption probing.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/advice/cinema.gif)
