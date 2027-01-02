---
title: "Dreamhack — Seccomp Auditing: Always Validating AUDIT_ARCH_X86_64"
description: "Why seccomp-bpf policies must validate architecture before syscall numbers — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-05-13"
slug: "dreamhack-seccomp-bypass-audit-and-architecture"
category: "Pwn"
series: "dreamhack"
seriesOrder: 10
difficulty: "Advanced"
tags: ["dreamhack", "pwn", "seccomp", "kernel"]
officialUrl: "https://dreamhack.io/"
featured: false
comments: true
readingTime: 4
---

Konbanwa, stargazers — **SuiiKawaii** here! 👋✨ Today we are dissecting **Dreamhack — Seccomp Auditing: Always Validating `AUDIT_ARCH_X86_64`**, one of the most classic Linux sandbox pitfalls: writing a `seccomp-bpf` syscall filter that checks `seccomp_data.nr` without first checking which CPU ABI the kernel is executing.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## How `seccomp-bpf` Evaluates Syscalls

When a process installs a `SECCOMP_MODE_FILTER` policy via `prctl(PR_SET_SECCOMP, ...)` or `seccomp(SECCOMP_SET_MODE_FILTER, ...)`, the kernel invokes the attached classic BPF (`cBPF`) program on every syscall entry, passing a read-only `struct seccomp_data` buffer:

```c
struct seccomp_data {
    int nr;                   /* offset 0: Syscall number */
    __u32 arch;               /* offset 4: AUDIT_ARCH_* value */
    __u64 instruction_pointer;/* offset 8: User RIP/EIP */
    __u64 args[6];            /* offset 16..63: Syscall arguments */
};
```

Here is the trap: on an x86-64 Linux kernel built with `CONFIG_IA32_EMULATION=y` (enabled by default on almost every mainstream distro), **a 64-bit user-space process can still issue 32-bit `i386` syscalls** (via `int 0x80` or a `retfq` switch to 32-bit code segment `0x23`), or **x32 ABI syscalls** (`nr | 0x40000000` if `CONFIG_X86_X32_ABI=y`). Each ABI uses a completely different syscall numbering table!

| Syscall | x86-64 (`AUDIT_ARCH_X86_64`) | IA-32 (`AUDIT_ARCH_I386`) | What x86-64 Thinks IA-32 `nr` Is |
|---|---|---|---|
| `open` | `2` | `5` | `fstat` (`5`) |
| `execve` | `59` | `11` | `munmap` (`11`) |
| `execveat` | `322` | `358` | (unused / allowed by blocklist) |

If a filter only blocks `nr == 59` (`execve`) and `nr == 2` (`open`) without inspecting `seccomp_data.arch`, executing `int 0x80` with `EAX = 11` passes right through as if the process called `munmap`, and the kernel dispatches `ia32_sys_call_table[11]` — which is 32-bit `execve`!

---

## Comparing Flawed vs. Validated cBPF Filters

Below is a minimal `sock_filter` comparison showing how a raw cBPF blocklist fails when it skips the `arch` check, and how adding the `AUDIT_ARCH_X86_64` and x32-bit guards closes the multi-ABI gap:

```c
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <stddef.h>
#include <sys/syscall.h>

/* BAD: Checks nr only — vulnerable to int 0x80 (AUDIT_ARCH_I386) and x32 ABI */
struct sock_filter insecure_filter[] = {
    BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, nr)),
    BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_execve, 0, 1),
    BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_KILL_PROCESS),
    BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW),
};

/* GOOD: Validate AUDIT_ARCH_X86_64 first, reject x32 bit, and use an allowlist */
struct sock_filter strict_filter[] = {
    BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, arch)),
    BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, AUDIT_ARCH_X86_64, 1, 0),
    BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_KILL_PROCESS),

    BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, nr)),
    BPF_JUMP(BPF_JMP | BPF_JGE | BPF_K, 0x40000000, 0, 1), /* Reject __X32_SYSCALL_BIT */
    BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_KILL_PROCESS),

    BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_read, 3, 0),
    BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_write, 2, 0),
    BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_exit_group, 1, 0),
    BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_KILL_PROCESS),
    BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW),
};
```

---

## Auditing Binaries with `seccomp-tools`

During a CTF or sandbox audit, `seccomp-tools dump` disassembles the installed BPF bytecode at runtime so you can spot missing `arch` checks or overly permissive default actions in seconds:

```text
$ seccomp-tools dump ./sandbox_vuln
 line  CODE  JT   JF      K
=================================
 0000: 0x20 0x00 0x00 0x00000000  A = sys_number
 0001: 0x15 0x00 0x01 0x0000003b  if (A != execve) goto 0003
 0002: 0x06 0x00 0x00 0x80000000  return KILL_PROCESS
 0003: 0x06 0x00 0x00 0x7fff0000  return ALLOW

$ seccomp-tools dump ./sandbox_hardened
 line  CODE  JT   JF      K
=================================
 0000: 0x20 0x00 0x00 0x00000004  A = arch
 0001: 0x15 0x01 0x00 0xc000003e  if (A == ARCH_X86_64) goto 0003
 0002: 0x06 0x00 0x00 0x80000000  return KILL_PROCESS
 0003: 0x20 0x00 0x00 0x00000000  A = sys_number
 0004: 0x35 0x00 0x01 0x40000000  if (A < 0x40000000) goto 0006
 0005: 0x06 0x00 0x00 0x80000000  return KILL_PROCESS
 0006: 0x15 0x03 0x00 0x00000000  if (A == read) goto 0010
 0007: 0x15 0x02 0x00 0x00000001  if (A == write) goto 0010
 0008: 0x15 0x01 0x00 0x000000e7  if (A == exit_group) goto 0010
 0009: 0x06 0x00 0x00 0x80000000  return KILL_PROCESS
 0010: 0x06 0x00 0x00 0x7fff0000  return ALLOW
```

---

## Production Hardening with `libseccomp`

Hand-writing cBPF arrays is error-prone. In production sandboxes, prefer **`libseccomp`**, which automatically emits the native `AUDIT_ARCH_*` prologue, rejects foreign ABIs, and enforces default-deny semantics:

```c
#include <seccomp.h>
#include <stdlib.h>

void install_sandbox(void) {
    scmp_filter_ctx ctx = seccomp_init(SCMP_ACT_KILL_PROCESS);
    if (!ctx) abort();

    if (seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(read), 0) < 0 ||
        seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(write), 0) < 0 ||
        seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(exit_group), 0) < 0) {
        abort();
    }
    if (seccomp_load(ctx) < 0) abort();
    seccomp_release(ctx);
}
```

- **Always use allowlists (`SCMP_ACT_KILL_PROCESS`), never blocklists:** New syscalls (such as `openat2`, `execveat`, or `io_uring_setup`) routinely bypass naive blocklists even when `arch` is checked.
- **Set `PR_SET_NO_NEW_PRIVS`** before loading seccomp in unprivileged processes so setuid binaries cannot elevate later.
- **Use `SECCOMP_RET_KILL_PROCESS` over `SECCOMP_RET_KILL_THREAD`** in multi-threaded apps so a rogue worker thread cannot die quietly while leaving siblings alive.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/protections/sui.gif)
