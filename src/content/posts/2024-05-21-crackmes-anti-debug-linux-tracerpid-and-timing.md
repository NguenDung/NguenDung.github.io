---
title: "Crackmes RE — Linux Anti-Debug Survey: TracerPid, ptrace & RDTSC"
description: "Cataloging common debugger-detection patterns seen in Linux crackmes & samples — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-07-25"
slug: "crackmes-anti-debug-linux-tracerpid-and-timing"
category: "Reverse Engineering"
series: "crackmes"
seriesOrder: 4
difficulty: "Intermediate"
tags: ["crackmes", "reverse-engineering", "anti-debugging", "linux"]
officialUrl: "https://crackmes.one/"
featured: false
comments: true
readingTime: 4
---

Konbanwa, researchers! **SuiiKawaii** here! 💙☄️ Ever load a Linux crackme into `gdb`, hit `run`, and watch it immediately print `"Debugger detected!"` or quietly take a bogus branch that fails every key check? That is anti-debugging in action. Today we are cataloging the three most common Linux user-space checks—`ptrace`, `TracerPid`, and `RDTSC` timing deltas—and showing how to diagnose and neutralize them cleanly in your lab.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Why Linux Binaries Probe for Debuggers

Unlike Windows—which exposes dedicated APIs like `IsDebuggerPresent()` and `CheckRemoteDebuggerPresent()`—Linux relies on kernel process-tracing semantics and `/proc` introspection. Most ELF crackmes and software protectors combine three orthogonal signals:

1. **Exclusive tracer lock (`ptrace`)**: Only one tracer can attach to a process at a time.
2. **Kernel metadata (`/proc/self/status`)**: The kernel exposes the PID of any active tracer directly in plain text.
3. **Execution latency (`RDTSC` / `clock_gettime`)**: Single-stepping or software breakpoints introduce millions of extra CPU cycles between two checkpoints.

Here is a compact C reference showing how all three checks appear in disassembled crackmes:

```c
#include <stdio.h>
#include <string.h>
#include <sys/ptrace.h>
#include <x86intrin.h>

static int check_tracer_pid(void) {
    FILE *f = fopen("/proc/self/status", "r");
    if (!f) return 0;
    char line[256];
    int traced = 0;
    while (fgets(line, sizeof(line), f)) {
        if (strncmp(line, "TracerPid:", 10) == 0) {
            int pid = 0;
            sscanf(line + 10, "%d", &pid);
            traced = (pid != 0);
            break;
        }
    }
    fclose(f);
    return traced;
}

int is_debugged(void) {
    if (ptrace(PTRACE_TRACEME, 0, NULL, NULL) == -1) return 1;
    if (check_tracer_pid()) return 1;

    unsigned long long t0 = __rdtsc();
    volatile int acc = 0;
    for (int i = 0; i < 64; i++) acc += i;
    unsigned long long t1 = __rdtsc();
    if ((t1 - t0) > 500000ULL) return 1;

    return 0;
}
```

Notice a subtle trap if a binary calls `ptrace(PTRACE_TRACEME)` *twice* in a row: the first call succeeds (`0`), attaching the process to itself/parent, and the second call returns `-1` (`EPERM`) even with no debugger attached—catching naive patches that blindly force every `ptrace` call to return `0`.

---

## 2. Bypassing Libc-Level Checks with `LD_PRELOAD`

When a binary calls glibc wrappers rather than raw inline `syscall` instructions, an `LD_PRELOAD` shim lets you intercept `ptrace` cleanly without modifying a single byte on disk. Notice how tracking call state handles the double-`PTRACE_TRACEME` trick accurately:

```c
#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <sys/ptrace.h>

static int traceme_called = 0;

long ptrace(enum __ptrace_request request, ...) {
    if (request == PTRACE_TRACEME) {
        if (!traceme_called) {
            traceme_called = 1;
            return 0; // Simulate successful initial attach
        }
        errno = EPERM;
        return -1; // Preserve realistic second-call failure
    }
    return 0;
}
```

Compile and test the shim inside an isolated lab directory:

```bash
$ gcc -shared -fPIC -O2 shim_ptrace.c -o shim_ptrace.so -ldl
$ gdb -q ./crackme_lab
(gdb) set exec-wrapper env LD_PRELOAD=./shim_ptrace.so
(gdb) run
```

Remember the hard boundary of `LD_PRELOAD`:
- It **does not work** on statically linked binaries, Go/Rust `syscall` wrappers that bypass libc, or SUID binaries (which ignore `LD_PRELOAD`).
- It **does not mask** `/proc/self/status` reads or `RDTSC` instructions unless you also hook `fopen`/`openat` or handle them in the debugger.

---

## 3. Neutralizing `TracerPid`, Raw Syscalls & `RDTSC` in `gdb`

When inline `syscall` instructions bypass `LD_PRELOAD`—or when you want full visibility without altering the binary's memory image—use `gdb` syscall catchpoints and **hardware breakpoints** (`hbreak`).

Why hardware breakpoints? Software breakpoints (`break`) overwrite the target instruction byte with `0xCC` (`INT3`). Many intermediate crackmes checksum their own `.text` section or scan for `0xCC` bytes; `hbreak` uses CPU debug registers (`DR0`–`DR3`), leaving `.text` untouched.

```gdb
# 1. Catch raw ptrace syscalls (rax = 101 on x86-64) and fake return 0
catch syscall ptrace
commands
  silent
  printf "[!] ptrace syscall intercepted at %p\n", $rip
  set $rax = 0
  continue
end

# 2. Catch openat on /proc/self/status and inspect caller
catch syscall openat
commands
  silent
  set $path = (char *)$rsi
  printf "[*] openat(%s)\n", $path
  continue
end

# 3. Skip RDTSC timing comparison cleanly using hardware breakpoint
hbreak *0x40138a
commands
  silent
  set $rdx = 0
  set $rax = 100
  continue
end
```

Setting `RDX:RAX` right after `rdtsc` normalizes the 64-bit timestamp delta so single-stepping never trips the cycle threshold. Keep in mind that `catch syscall` can slow tight loops; once you identify the exact `rip` of the check from the first hit, replace the global syscall catchpoint with a targeted `hbreak` at that single instruction.

---

## 4. Defensive Perspective: Anti-Debug Is Delay, Not Security

When auditing software protections or reviewing product binaries for tamper resistance, keep realistic expectations:
- **Anti-debugging raises analysis cost temporarily; it never enforces confidentiality.** Any secret embedded in client-controlled memory can still be extracted via kernel probes (`eBPF`), memory snapshots, or emulation (`QEMU`).
- **Avoid brittle self-check traps that break legitimate users.** Checking `TracerPid` or `RDTSC` can false-positive on heavy CPU throttling, hypervisors, or crash-reporting agents (`gdb`/`lldb` crash handlers).
- **Keep sensitive validation and proprietary algorithms server-side**, using client integrity checks only as defense-in-depth telemetry rather than a trust boundary.

---

## Thanks for reading!

Don't let `EPERM` ruin your trace — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
