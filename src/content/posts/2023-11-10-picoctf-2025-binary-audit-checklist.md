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
readingTime: 4
---

Konmachi — **SuiiKawaii** here! 💙✨ Whenever you download an unfamiliar ELF binary in a Pwn challenge—or triage a third-party native helper during an application security review—jumping straight into GDB without profiling the binary wastes time. Having a disciplined five-step intake workflow turns mysterious machine code into clear control-flow boundaries in under five minutes.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## Why Structured Triage Beats Blind Debugging

Before setting a single breakpoint, you need four pieces of ground truth:

1. **ABI & linking model:** Is it 32-bit or 64-bit, dynamically linked against system `libc.so.6`, or statically compiled with stripped symbols?
2. **Active binary mitigations:** Which exploit primitives are blocked at compile/link time (NX, Stack Canaries, PIE, RELRO)?
3. **Input entry points:** Where do untrusted bytes enter (`read`, `fgets`, `gets`, `scanf`, `recv`, `argv`, environment variables)?
4. **Trust & bounds assumptions:** Does the program compute buffer lengths with signed integers, trust user strings in `printf`, or reuse freed heap chunks?

---

## Step 1 & 2: File Identification and Mitigation Mapping

Start every binary audit with `file`, `checksec`, and `readelf` in one quick terminal pass:

```bash
$ file ./vuln
./vuln: ELF 64-bit LSB executable, x86-64, version 1 (SYSV), dynamically linked,
interpreter /lib64/ld-linux-x86-64.so.2, not stripped

$ checksec --file=./vuln
RELRO           STACK CANARY      NX            PIE             RPATH      RUNPATH
Partial RELRO   No canary found   NX enabled    No PIE          No RPATH   No RUNPATH

$ readelf -d ./vuln | grep NEEDED
 0x0000000000000001 (NEEDED)             Shared library: [libc.so.6]
```

Reading those three outputs together immediately tells you the security posture:

- **`No PIE` + `Partial RELRO`:** Code addresses (`.text`, `.plt`, `.got.plt`) are fixed at load time, and the Global Offset Table remains writable after symbol resolution.
- **`No canary found`:** Stack frames lack the randomized `fs:0x28` guard cookie before saved `rbp` and the return address.
- **`NX enabled`:** Stack and heap pages are non-executable (`RW-`), preventing direct shellcode execution on the stack.

---

## Step 3 & 4: Strings, Symbols, and Ghidra Control-Flow Mapping

Next, inspect readable strings and symbol tables to locate interesting functions (`win`, `authenticate`, `read_flag`, `parse_packet`) before opening Ghidra:

```c
// Typical memory-safety bugs surfaced during Ghidra decompilation review
#include <stdio.h>
#include <unistd.h>

void audit_targets(void) {
    char name[64];
    int len = 0;

    // Bug 1: Unbounded format string if user controls 'name'
    fgets(name, sizeof(name), stdin);
    printf(name); // Unsafe: should be printf("%s", name) or fputs(name, stdout)

    // Bug 2: Signed-to-unsigned mismatch (negative len passes < 64 check, becomes huge in read)
    scanf("%d", &len);
    if (len < (int)sizeof(name)) {
        read(STDIN_FILENO, name, (size_t)len);
    }
}
```

In Ghidra's **Decompiler** and **Symbol Tree**, focus on three specific checks:
- **Every input call's destination size:** Compare the `nbytes` argument of `read`/`fgets`/`memcpy` against the stack frame offset (`char buf[64]` at `rbp-0x50` vs `rbp-0x40`).
- **Signed integer guards:** Any `if (len <= MAX_SIZE)` check using a signed `int` fails if `len` is negative and later cast to `size_t`.
- **Pointer lifetimes:** Note where `free()` is called and verify the pointer is immediately nulled (`ptr = NULL;`) to prevent dangling-pointer reuse.

---

## Step 5: Dynamic Verification in GDB / pwndbg

Once Ghidra maps the target function, verify your static assumptions dynamically in GDB (`pwndbg` or `gef`):

```bash
$ gdb -q ./vuln
pwndbg> info functions
0x0000000000401176  main
0x0000000000401142  audit_targets

pwndbg> b *audit_targets+34
Breakpoint 1 at 0x401164
pwndbg> run < test_input.txt
pwndbg> vmmap
LEGEND: STACK | HEAP | CODE | DATA | WX | RODATA
          0x400000           0x401000 r--p     1000      0 ./vuln
          0x401000           0x402000 r-xp     1000   1000 ./vuln
    0x7ffffffde000     0x7ffffffff000 rw-p    21000      0 [stack]

pwndbg> telescope $rsp 8
00:0000│ rsp 0x7fffffffdc90 ◂— 'AAAA...'
01:0008│     0x7fffffffdc98 ◂— 0x0
```

`vmmap` confirms page permissions (`r-xp` vs `rw-p`), while `telescope` shows stack layout, saved registers, and exact byte distances relative to `$rsp`/`$rbp`.

---

## Compiler Hardening & Code-Review Checklist

From a defensive engineering perspective, almost every classic C/C++ CTF memory bug disappears—or becomes far harder to reach—when you enforce strict compiler warnings and modern hardening flags in CI:

```makefile
CFLAGS := -O2 -Wall -Wextra -Werror -Wformat=2 -Wformat-security \
          -Wconversion -fstack-protector-strong -D_FORTIFY_SOURCE=3 \
          -fPIE -fstack-clash-protection
LDFLAGS := -pie -Wl,-z,relro,-z,now -Wl,-z,noexecstack
```

### Triage & Remediation Summary
- **Inventory mitigations first:** Never design an analysis or hardening plan without recording `ARCH`, `PIE`, `Canary`, `NX`, and `RELRO`.
- **Replace unsafe libc APIs:** Ban `gets`, `strcpy`, `sprintf`, and single-argument `printf(user_input)`.
- **Enable Sanitizers in CI:** Run unit and fuzz tests (`libFuzzer` / `AFL++`) under `-fsanitize=address,undefined` so out-of-bounds reads, signed overflows, and use-after-free bugs fail builds before release.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/advice/suihi.gif)
