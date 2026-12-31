---
title: "pwn.college — Auditing Seccomp-BPF Filters for Architecture & Syscall Gaps"
description: "Checking BPF filters for missing `AUDIT_ARCH_X86_64` checks, `openat`/`openat2` equivalents, and `io_uring` bypasses."
pubDate: "2023-02-15"
slug: "pwncollege-seccomp-sandbox-escape-auditing"
category: "Pwn"
series: "pwncollege"
seriesOrder: 9
difficulty: "Advanced"
tags: ["pwncollege","pwn","seccomp","kernel","linux"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ Once you move past basic stack or shellcode challenges on **pwn.college**, sandboxing quickly enters the picture via **seccomp-BPF**. Auditing these filters is one of my favorite defensive exercises because a single missing comparison in a Berkeley Packet Filter program can quietly invalidate an entire sandbox boundary.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## How Seccomp-BPF Evaluates Syscall Metadata

When a process installs a `SECCOMP_MODE_FILTER` policy via `prctl(PR_SET_SECCOMP, ...)` or the `seccomp()` syscall, the Linux kernel runs a classic BPF program on every subsequent syscall before dispatching it. Rather than reading user registers directly by name, the BPF VM receives a read-only `struct seccomp_data` payload:

| Offset | Field | Purpose in Policy Audits |
|---|---|---|
| `0x00` | `nr` | Syscall number (`rax` on `x86_64`) |
| `0x04` | `arch` | Architecture identifier (e.g. `AUDIT_ARCH_X86_64`) |
| `0x08` | `instruction_pointer` | User-space RIP at syscall time |
| `0x10` | `args[0..5]` | Up to six 64-bit syscall arguments |

Crucially, syscall numbers are **ABI-specific**. On `x86_64`, `execve` is syscall `59`, whereas under 32-bit `i386` compatibility (`int 0x80`), `execve` is `11` and `open` is `5`—and `x32` ABI syscalls set bit `0x40000000` (`__X32_SYSCALL_BIT`). If the BPF filter fails to inspect `seccomp_data.arch` first, a process can switch ABI invocation paths and bypass number-based checks completely.

---

## Auditing Filter Rules with `seccomp-tools`

During binary audits, `seccomp-tools` disassembles the installed BPF bytecode into human-readable decision trees. Running it against a lab binary immediately reveals whether a filter starts with an architecture check and whether it relies on a brittle denylist:

```bash
seccomp-tools dump ./sandbox_demo
```

```text
 line  CODE  JT   JF      K
=================================
 0000: 0x20 0x00 0x00 0x00000000  A = sys_number
 0001: 0x15 0x04 0x00 0x00000002  if (A == open) goto 0006
 0002: 0x15 0x03 0x00 0x0000003b  if (A == execve) goto 0006
 0003: 0x15 0x02 0x00 0x00000039  if (A == fork) goto 0006
 0004: 0x15 0x01 0x00 0x00000101  if (A == openat) goto 0006
 0005: 0x06 0x00 0x00 0x7fff0000  return ALLOW
 0006: 0x06 0x00 0x00 0x00000000  return KILL
```

Look closely at line `0000`: it jumps straight into `A = sys_number` (`offset 0x00`) without ever loading `arch` (`offset 0x04`). Even on `x86_64` alone, line `0005` defaults to `ALLOW`, turning this into a denylist with massive blind spots.

---

## Common Audit Blind Spots: Architecture, Aliases & Async Rings

When reviewing custom seccomp filters in real services or pwn.college sandbox challenges, four recurring flaws account for most escapes:

1. **Missing `AUDIT_ARCH_X86_64` check:** Without `if (arch != AUDIT_ARCH_X86_64) return KILL`, 32-bit `i386` syscalls or `x32` bit-masked syscalls (`0x40000000 | nr`) evaluate against completely different syscall tables.
2. **Legacy vs. modern `*at` / `*2` syscalls:** Blocking `open` (`2`) and `openat` (`257`) still leaves `openat2` (`437`) open; blocking `execve` (`59`) leaves `execveat` (`322`) open.
3. **File descriptor and memory-sharing equivalents:** Even if file-opening syscalls are blocked, interfaces such as `sendfile`, `splice`, `process_vm_readv`, or `memfd_create` may expose unintended paths if left in a default-allow policy.
4. **Asynchronous submission via `io_uring`:** Allowing `io_uring_setup` (`425`) and `io_uring_enter` (`426`) lets a sandboxed task submit `IORING_OP_OPENAT` or `IORING_OP_READ` requests inside kernel worker queues, where per-syscall seccomp hooks do not inspect individual SQEs.

Here is an example of the classic flawed C filter that produces the weak BPF table above:

```c
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <sys/prctl.h>
#include <sys/syscall.h>

void install_weak_denylist(void) {
    struct sock_filter filter[] = {
        // FLAW: Never validates BPF_ABS | 4 (seccomp_data.arch)
        BPF_STMT(BPF_LD | BPF_W | BPF_ABS, 0),
        BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, SYS_open, 4, 0),
        BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, SYS_execve, 3, 0),
        BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, SYS_fork, 2, 0),
        BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, SYS_openat, 1, 0),
        // FLAW: Default-allow policy misses openat2, execveat, io_uring_setup, etc.
        BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW),
        BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_KILL_PROCESS),
    };
    struct sock_fprog prog = {
        .len = (unsigned short)(sizeof(filter) / sizeof(filter[0])),
        .filter = filter,
    };
    prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0);
    prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &prog);
}
```

---

## Verifying Filter Coverage in a Lab Harness

Instead of manually eyeballing raw hex offsets, you can write a quick Python audit check around `seccomp-tools` output (or `scmp_sys_resolver`) in CI to verify that every sandboxed binary enforces architecture pinning and rejects high-risk syscalls:

```python
import subprocess

REQUIRED_BLOCKED = ["open", "openat", "openat2", "execve", "execveat", "io_uring_setup"]

out = subprocess.check_output(["seccomp-tools", "dump", "./sandbox_hardened"], text=True)
assert "AUDIT_ARCH_X86_64" in out, "Missing x86_64 architecture check in BPF header!"
assert "return ALLOW" in out and "return KILL" in out

# Confirm default action at the tail of the filter is KILL, not ALLOW
tail_line = [line for line in out.strip().splitlines() if "return" in line][-1]
assert "KILL" in tail_line, f"Filter appears to use default-allow tail: {tail_line}"
print("[+] Seccomp policy verified: arch-pinned allowlist active.")
```

---

## Designing Resilient Allowlist Policies with `libseccomp`

Hand-writing raw `struct sock_filter` arrays is error-prone because jump offsets (`JT`/`JF`) shift every time a rule is added. Using **`libseccomp`** generates architecture checks automatically and defaults cleanly to `SCMP_ACT_KILL_PROCESS`:

```c
#include <seccomp.h>

int install_strict_allowlist(void) {
    scmp_filter_ctx ctx = seccomp_init(SCMP_ACT_KILL_PROCESS);
    if (!ctx) return -1;

    // libseccomp enforces native AUDIT_ARCH_X86_64 by default
    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(read), 0);
    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(write), 0);
    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(fstat), 0);
    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(brk), 0);
    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(exit_group), 0);

    int rc = seccomp_load(ctx);
    seccomp_release(ctx);
    return rc;
}
```

### Audit Checklist
- Always verify `seccomp_data.arch == AUDIT_ARCH_X86_64` (and `nr < __X32_SYSCALL_BIT` if writing raw BPF) at instruction `0000`.
- Never ship a default-allow denylist; permit only the minimal syscalls required after initialization.
- Remember `PR_SET_NO_NEW_PRIVS` must precede unprivileged `seccomp()` installation, and `seccomp-tools` should be part of release verification.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
