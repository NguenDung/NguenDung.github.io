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
readingTime: 6
---

Launching GDB on an unfamiliar ELF binary before profiling its headers and mitigations is like debugging a production crash without reading the kernel logs—you spend twenty minutes chasing `.plt` stubs or wondering why your breakpoints move on every launch. A disciplined five-step intake pass turns raw machine code into an actionable attack-surface map in under five minutes, whether you are triaging a Pwn challenge or auditing a third-party native helper binary.

![Suisei Intro](/assets/images/wsl/hi.gif)

---

## The Five-Minute ELF Intake Pipeline

Before setting a single breakpoint, establish four pieces of ground truth: ABI and linkage, active binary mitigations, untrusted input sinks, and trust/bounds assumptions.

```text
  [1] Architecture & Linkage     file / readelf -h -d / ldd
               |
  [2] Exploit Mitigations        checksec / readelf -l (GNU_STACK, GNU_RELRO)
               |
  [3] Imports & String Landmarks strings / nm / readelf --dyn-syms / ltrace
               |
  [4] Sink-to-Source Audit       Ghidra decompiler (bounds, signedness, lifetimes)
               |
  [5] Dynamic Proof in GDB       pwndbg (vmmap, got, canary, telescope)
```

---

## Phase 1 & 2: ELF Headers, Linkage, and Active Mitigations

Start every audit in the shell with `file`, `checksec`, and `readelf`:

```bash
$ file ./vuln
./vuln: ELF 64-bit LSB executable, x86-64, version 1 (SYSV), dynamically linked,
interpreter /lib64/ld-linux-x86-64.so.2, not stripped

$ checksec --file=./vuln
RELRO           STACK CANARY      NX            PIE             RPATH      RUNPATH
Partial RELRO   No canary found   NX enabled    No PIE          No RPATH   No RUNPATH

$ readelf -d ./vuln | grep -E "NEEDED|BIND_NOW|RUNPATH"
 0x0000000000000001 (NEEDED)             Shared library: [libc.so.6]
```

Reading those outputs together immediately defines what is fixed and what is guarded:

- **`No PIE` (`ET_EXEC`) vs. `PIE enabled` (`ET_DYN`):** Without PIE, `.text`, `.rodata`, and `.got.plt` load at fixed virtual addresses (typically `0x400000`). With PIE, ASLR randomizes the base address on every run unless a pointer leak reveals it.
- **`Partial RELRO` vs. `Full RELRO`:** Partial RELRO marks `.init_array`/`.fini_array` read-only after startup, yet leaves `.got.plt` writable so lazy binding (`_dl_runtime_resolve`) can patch function pointers on first call. Full RELRO (`BIND_NOW` in `readelf -d`) resolves all imports before `main()` and remaps the entire GOT read-only (`r--`).
- **`No canary found` vs. `Canary found`:** Stack canaries place a per-process random guard word from `fs:0x28` (x86-64) right before saved `rbp`/`rip`. A canary blocks linear stack overflows from returning cleanly, yet does **nothing** against format-string leaks, out-of-bounds indexed writes, or heap corruption.
- **`NX enabled` (`PT_GNU_STACK` = `RW`):** Stack and heap pages lack execute permission, stopping direct shellcode execution on the stack.

Also check `RPATH`/`RUNPATH` and whether the binary is **stripped** or **statically linked**: static binaries bundle `libc` directly (making `strings` huge and `checksec` report `No PIE`), whereas stripped dynamic binaries discard `.symtab` while keeping `.dynsym` intact—so `readelf --dyn-syms ./vuln` still reveals every imported `libc` call (`gets`, `printf`, `malloc`, `system`).

---

## Phase 3 & 4: Imports, Runtime Tracing & Ghidra Sink-to-Source Review

Before opening Ghidra, run `strings -tx` (which prints hex offsets alongside each string) and `ltrace` on a dummy input to watch which `libc` calls fire at runtime:

```bash
$ strings -tx ./vuln | grep -E "flag|admin|Enter|/bin/sh"
$ ltrace ./vuln <<< "test_input"
```

Note one classic `ltrace` gotcha: on binaries compiled with `Full RELRO` or custom `syscall` wrappers, `ltrace` may miss PLT hooks—in that case `strace -e trace=read,write,openat,execve ./vuln` still captures every kernel boundary cleanly.

Inside Ghidra, work **backward from dangerous sinks** rather than reading `main()` top-to-bottom:

```c
#include <stdio.h>
#include <unistd.h>

void audit_targets(void) {
    char name[64];
    int len = 0;

    // Sink 1: Controlled format string if user controls `name`
    fgets(name, sizeof(name), stdin);
    printf(name); // Bug: missing "%s" specifier allows %p/%n memory read/write

    // Sink 2: Signed-to-unsigned integer mismatch
    scanf("%d", &len);
    if (len < (int)sizeof(name)) {
        read(STDIN_FILENO, name, (size_t)len); // Negative `len` passes check, becomes huge size_t!
    }
}
```

During static review, audit three invariants on every input routine:
1. **Destination capacity vs. copy length:** Match Ghidra's stack variable offset (`local_48` = `rbp - 0x40`, i.e. 64 bytes to saved `rbp`) against the byte count passed to `read`, `fgets`, `memcpy`, or `snprintf`. Watch for off-by-one NUL writes (`buf[64] = '\0'`) that overwrite the low byte of saved `rbp`!
2. **Signedness & integer overflow:** Flag any `if (len <= MAX)` check on a signed `int` passed to `read`/`memcpy`, as well as `malloc(count * elem_size)` arithmetic that can wrap 32/64 bits.
3. **Pointer lifetimes:** On error-handling `goto cleanup` paths, verify `free(ptr)` is followed by `ptr = NULL` so subsequent menu iterations cannot trigger double-free or use-after-free.

---

## Phase 5: Dynamic Verification in GDB / pwndbg

Confirm your static offsets against live process state in `gdb` (`pwndbg` or `gef`):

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
pwndbg> telescope $rsp 10
```

`vmmap` verifies exact page permissions (`r-xp` vs `rw-p`), `got` displays which GOT slots are currently resolved or writable, `canary` prints the runtime guard value at `fs:0x28`, and `telescope` visualizes exact byte distances from `$rsp` to saved `rbp` and the return address.

---

## Production Hardening & Binary Release Gates

In production engineering, manual ELF triage scales into automated CI policy and runtime telemetry:

```makefile
CFLAGS := -O2 -Wall -Wextra -Werror -Wformat=2 -Wformat-security \
          -Wconversion -fstack-protector-strong -D_FORTIFY_SOURCE=3 \
          -fPIE -fstack-clash-protection -fcf-protection=full
LDFLAGS := -pie -Wl,-z,relro,-z,now -Wl,-z,noexecstack
```

- **Enforce compiler baselines:** `-D_FORTIFY_SOURCE=3` replaces bounded `memcpy`/`sprintf`/`strcpy` calls with runtime `__*_chk` length checks when the compiler knows destination sizes, while `-Wformat-security -Werror` blocks `printf(user_input)` at compile time.
- **Gate releases with `hardening-check` / `checksec`:** Fail CI builds if any shipped ELF lacks PIE, Full RELRO, NX, or stack canaries.
- **Fuzz with Sanitizers & monitor crashes:** Run `libFuzzer` or `AFL++` targets compiled with `-fsanitize=address,undefined` before release, and alert in production EDR/auditd logs on repeated `SIGSEGV`/`SIGABRT` core dumps (`__stack_chk_fail` or `FORTIFY_SOURCE` aborts), which often signal active memory-corruption probing.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/advice/cinema.gif)
