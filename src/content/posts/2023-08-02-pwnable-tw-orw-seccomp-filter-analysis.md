---
title: "pwnable.tw — orw: Inspecting Seccomp Filters with seccomp-tools"
description: "Dumping BPF bytecode with seccomp-tools to verify sandbox boundaries — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-08-22"
slug: "pwnable-tw-orw-seccomp-filter-analysis"
category: "Pwn"
series: "pwnable"
seriesOrder: 11
difficulty: "Intermediate"
tags: ["pwnable", "pwn", "seccomp", "x86-64"]
officialUrl: "https://pwnable.kr/"
featured: false
comments: true
readingTime: 4
---

Hello everyone — **SuiiKawaii** here! 👋✨ Today we are auditing **pwnable.tw — orw**, a classic sandboxing challenge whose name literally stands for *Open-Read-Write*. Instead of guessing which Linux syscalls a binary allows, we will inspect its kernel BPF filter directly using `seccomp-tools` and examine the subtle pitfalls that break hand-rolled seccomp policies in real production sandboxes!

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## How `orw` Installs Its Seccomp Filter

Inside `orw_seccomp()`, the 32-bit binary drops privilege escalation (`PR_SET_NO_NEW_PRIVS`) and loads a classic BPF (`cBPF`) filter via `prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &prog)` right before transferring control to user-supplied instructions.

Rather than reversing raw `sock_filter` hex arrays by hand in Ghidra, we can dump and disassemble the exact BPF program with `seccomp-tools`:

```bash
$ seccomp-tools dump ./orw
 line  CODE  JT   JF      K
=================================
 0000: 0x20 0x00 0x00 0x00000004  A = arch
 0001: 0x15 0x00 0x09 0x40000003  if (A != ARCH_I386) goto 0011
 0002: 0x20 0x00 0x00 0x00000000  A = sys_number
 0003: 0x15 0x06 0x00 0x000000ad  if (A == rt_sigreturn) goto 0010
 0004: 0x15 0x05 0x00 0x00000077  if (A == sigreturn) goto 0010
 0005: 0x15 0x04 0x00 0x00000005  if (A == open) goto 0010
 0006: 0x15 0x03 0x00 0x00000003  if (A == read) goto 0010
 0007: 0x15 0x02 0x00 0x00000004  if (A == write) goto 0010
 0008: 0x15 0x01 0x00 0x00000001  if (A == exit) goto 0010
 0009: 0x15 0x00 0x01 0x000000fc  if (A != exit_group) goto 0011
 0010: 0x06 0x00 0x00 0x7fff0000  return ALLOW
 0011: 0x06 0x00 0x00 0x00050001  return ERRNO(1)
```

Every syscall invoked by the process passes through this small kernel-side state machine against `struct seccomp_data`:

```c
// Kernel ABI structure evaluated by seccomp cBPF programs (<linux/seccomp.h>)
struct seccomp_data {
    int nr;                   // offset 0x00: syscall number
    __u32 arch;               // offset 0x04: AUDIT_ARCH_* constant
    __u64 instruction_pointer;// offset 0x08: user-space PC at syscall
    __u64 args[6];            // offset 0x10: register arguments
};
```

Here, `orw` checks `arch == ARCH_I386` (`0x40000003`), permits `rt_sigreturn`, `sigreturn`, `open`, `read`, `write`, `exit`, and `exit_group`, and returns `EPERM` (`ERRNO(1)`) for everything else—blocking `execve`, `socket`, and `fork`.

---

## Three Common Seccomp Audit Pitfalls

Inspecting `seccomp-tools` output across real-world container runtimes and sandboxed services reveals three recurring design flaws:

1. **Omitting the `arch` Check (`AUDIT_ARCH_*` Confusion):**
   If a 64-bit filter inspects `sys_number` without first asserting `arch == AUDIT_ARCH_X86_64` (`0xc000003e`), a process can invoke 32-bit compatibility syscalls (`int 0x80`) or `x32` ABI syscalls (`__X32_SYSCALL_BIT`). Because syscall numbers differ across ABIs, allowing `x86_64` syscall `11` (`munmap`) accidentally permits `i386` syscall `11` (`execve`)!

```text
# Example of an UNSAFE 64-bit filter missing line 0000-0001 (arch check):
# x86_64 sys_munmap == 11  |  i386 sys_execve == 11
# Without `if (A != ARCH_X86_64) goto KILL`, int 0x80 with EAX=11 bypasses an execve denylist.
```

2. **Assuming Seccomp Can Filter File Paths:**
   Seccomp-bpf intentionally **cannot dereference user-space pointers** (`args[0]` in `open(pathname, flags)`). If BPF followed pointers, another thread could modify the pathname string in memory *after* the BPF check and *before* the kernel copied it (a TOCTOU race). Consequently, allowing `open` or `openat` inside the same process that already holds sensitive files on disk means `open + read + write` still exposes local secrets.
3. **Using `SECCOMP_RET_ERRNO` Instead of `KILL` for Forbidden Calls:**
   Returning `ERRNO(1)` on unexpected syscalls allows an attacker inside the sandbox to probe every syscall number silently without crashing the worker. High-assurance sandboxes default to `SCMP_ACT_KILL_PROCESS` so violations terminate immediately and surface in audit logs.

---

## Hardening Sandboxes with `libseccomp` & Privilege Separation

Never write raw `BPF_STMT` arrays by hand when `libseccomp` handles architecture validation and `x32` bitmasking automatically. And when a sandboxed worker needs limited file access, pair `libseccomp` with **Landlock LSM** (for path-scoped open restrictions) or **pre-open file descriptors** in a privileged parent before dropping `open`/`openat` entirely:

```c
#include <seccomp.h>
#include <stdlib.h>

int install_strict_worker_sandbox(void) {
    // Default action kills the entire process on any unapproved syscall
    scmp_filter_ctx ctx = seccomp_init(SCMP_ACT_KILL_PROCESS);
    if (!ctx) return -1;

    // Pre-open required FDs BEFORE loading seccomp, then allow only read/write/exit
    int rc = 0;
    rc |= seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(read), 0);
    rc |= seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(write), 0);
    rc |= seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(exit_group), 0);
    rc |= seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(rt_sigreturn), 0);

    if (rc == 0) {
        rc = seccomp_load(ctx);
    }
    seccomp_release(ctx);
    return rc;
}
```

### Verification Checklist
- Run `seccomp-tools dump ./your_binary` in CI to assert that **line 0000 checks `arch`** and no `open`/`openat`/`execve` slips into compute-only worker sandboxes.
- Prefer **pre-opened file descriptors** or **Landlock** over allowing `openat` in seccomp-protected processes.
- Log and alert on `SIGSYS` (`SECCOMP_RET_KILL_PROCESS` / `SECCOMP_RET_TRAP`) events via `auditd` (`type=SECCOMP`) so policy probes never go unnoticed.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
