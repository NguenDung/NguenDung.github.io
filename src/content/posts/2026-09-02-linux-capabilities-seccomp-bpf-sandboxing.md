---
title: "Linux Process Sandboxing: Capabilities, Namespaces, Landlock & Seccomp-BPF"
description: "Reducing kernel attack surface in Linux services and CTF challenges by dropping root capabilities, confining filesystem access with Landlock, and filtering syscalls."
pubDate: "2026-08-30"
slug: "linux-capabilities-seccomp-bpf-sandboxing"
category: "Playbooks"
difficulty: "Advanced"
tags: ["playbook","linux","seccomp","kernel","pwn"]
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋🐧 Whether you are hardening a network-facing parser daemon in production or locking down a Pwn challenge runner so a heap exploit cannot pop `/bin/sh`, Linux gives you a stacked set of kernel primitives. Today we are walking through **Capabilities**, **Namespaces**, **Landlock LSM**, and **Seccomp-BPF**—and the subtle traps that break naive sandboxes.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## Kernel Attack Surface & Isolation Layers

A single isolation control is rarely sufficient on Linux. Dropping to an unprivileged UID still leaves roughly 350+ kernel syscalls reachable, including `io_uring_setup`, `userfaultfd`, `keyctl`, and network socket families that regularly harbor kernel memory-corruption bugs. Defense in depth stacks four independent kernel boundaries:

1. **NoNewPrivileges (`PR_SET_NO_NEW_PRIVS`):** Prevents `execve` from ever granting elevated privileges via `setuid`/`setgid` binaries or file capabilities (`CAP_SYS_ADMIN`), and is required for unprivileged `seccomp` and `landlock` installation.
2. **Linux Capabilities & User Namespaces:** Strip `CAP_NET_RAW`, `CAP_SYS_PTRACE`, `CAP_DAC_OVERRIDE`, and the entire bounding set (`PR_CAPBSET_DROP`) once initialization (such as binding port 443) completes.
3. **Landlock LSM (Linux 5.13+):** Unprivileged, stackable filesystem access control that restricts an application and its children to explicit directory hierarchies and operations (`LANDLOCK_ACCESS_FS_READ_FILE`, etc.) without needing root or AppArmor/SELinux policy compilation.
4. **Seccomp-BPF:** Classic BPF bytecode executed at syscall entry (`tracehook_report_syscall_entry`) that filters both syscall numbers and scalar arguments against an allowlist.

---

## Common Sandboxing Bypass Modes

Before shipping a sandbox, audit for these classic pitfalls—especially common in CTF environments and custom C/Rust wrappers:

- **Missing Seccomp architecture validation:** On `x86_64` kernels with `CONFIG_IA32_EMULATION=y`, executing `int 0x80` invokes 32-bit syscall numbers (where `sys_execve` is `11`, not `59`!). A filter that checks `nr == 59` without first checking `arch == AUDIT_ARCH_X86_64` is trivially bypassed.
- **Allowing `clone`/`unshare` with `CLONE_NEWUSER`:** Unprivileged user namespaces expose `CAP_SYS_ADMIN`-gated subsystems inside the new namespace (e.g., `nf_tables`, `overlayfs` quirks) unless `RestrictNamespaces=` or seccomp blocks `unshare`/`clone`.
- **Pointer-argument TOCTOU in Seccomp:** BPF cannot safely dereference userland pointers (like `const char *pathname` in `openat`). Never try to filter file paths inside Seccomp-BPF; delegate path confinement to **Landlock** or **mount namespaces** (`pivot_root`).
- **Overlooking `io_uring`:** Allowing `io_uring_setup` lets a compromised worker issue asynchronous reads, writes, or `openat` operations via ring buffers without hitting standard syscall hooks on older kernels.

---

## Concrete Multi-Layer Sandbox Implementation

For systemd-managed services, start with declarative kernel isolation at the unit layer so the process never begins life with host filesystem visibility or dangerous capabilities:

```ini
# /etc/systemd/system/untrusted-parser.service
[Service]
DynamicUser=yes
NoNewPrivileges=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectSystem=strict
ProtectHome=yes
ReadOnlyPaths=/srv/parser/rules
CapabilityBoundingSet=
RestrictNamespaces=yes
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
SystemCallArchitectures=native
SystemCallFilter=@system-service ~@privileged ~@resources ~@mount ~@raw-io
```

Inside custom binaries (or multi-stage worker forks that need to drop privileges *after* reading config), pair `PR_SET_NO_NEW_PRIVS` with **Landlock** and **libseccomp** right before entering the untrusted parsing loop:

```c
// sandbox.c — compile with: gcc -O2 sandbox.c -lseccomp -o sandbox
#define _GNU_SOURCE
#include <linux/landlock.h>
#include <seccomp.h>
#include <sys/prctl.h>
#include <sys/syscall.h>
#include <fcntl.h>
#include <unistd.h>

static int apply_landlock_ro(const char *allowed_dir) {
    struct landlock_ruleset_attr attr = {
        .handled_access_fs = LANDLOCK_ACCESS_FS_READ_FILE |
                             LANDLOCK_ACCESS_FS_READ_DIR |
                             LANDLOCK_ACCESS_FS_WRITE_FILE
    };
    int ruleset_fd = syscall(SYS_landlock_create_ruleset, &attr, sizeof(attr), 0);
    if (ruleset_fd < 0) return -1;

    int dir_fd = open(allowed_dir, O_PATH | O_CLOEXEC);
    struct landlock_path_beneath_attr path_attr = {
        .allowed_access = LANDLOCK_ACCESS_FS_READ_FILE | LANDLOCK_ACCESS_FS_READ_DIR,
        .parent_fd = dir_fd,
    };
    syscall(SYS_landlock_add_rule, ruleset_fd, LANDLOCK_RULE_PATH_BENEATH, &path_attr, 0);
    close(dir_fd);

    int rc = syscall(SYS_landlock_restrict_self, ruleset_fd, 0);
    close(ruleset_fd);
    return rc;
}

int install_worker_sandbox(const char *data_dir) {
    if (prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) != 0) return -1;
    if (apply_landlock_ro(data_dir) != 0) return -1;

    scmp_filter_ctx ctx = seccomp_init(SCMP_ACT_KILL_PROCESS);
    if (!ctx) return -1;
    // libseccomp enforces AUDIT_ARCH_X86_64 by default; deny io_uring & execve via allowlist
    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(read), 0);
    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(write), 0);
    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(close), 0);
    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(exit_group), 0);
    return seccomp_load(ctx);
}
```

---

## Runtime Inspection & Verification

Always inspect live `/proc` state and disassemble the installed BPF filter to confirm no capability or ABI gap slipped in:

```bash
# Verify capability masks, NoNewPrivs, and active Seccomp filter mode (2 = filter)
grep -E "Uid|Gid|NoNewPrivs|CapEff|CapBnd|Seccomp" /proc/$(pgrep -n untrusted-parse)/status
systemd-analyze security untrusted-parser.service | tail -n 8

# Output:
# Uid:    61422   61422   61422   61422
# NoNewPrivs:     1
# CapEff: 0000000000000000
# CapBnd: 0000000000000000
# Seccomp:        2
# Seccomp_filters:        1
```

For raw BPF filters (including CTF binaries), dump the exact syscall decision tree with `seccomp-tools` and verify the very first instruction validates `arch == ARCH_X86_64`:

```bash
seccomp-tools dump ./sandbox

#  line  CODE  JT   JF      K
# =================================
#  0000: 0x20 0x00 0x00 0x00000004  A = arch
#  0001: 0x15 0x00 0x06 0xc000003e  if (A != ARCH_X86_64) goto 0008
#  0002: 0x20 0x00 0x00 0x00000000  A = sys_number
#  0003: 0x15 0x04 0x00 0x00000000  if (A == read) goto 0008
```

---

## Hardening Checklist

- **Always set `NoNewPrivs=1`** before installing Landlock or Seccomp so child binaries cannot elevate privileges.
- **Pin `SystemCallArchitectures=native`** (or check `AUDIT_ARCH_X86_64` at BPF line 0) to eliminate 32-bit `int 0x80` and x32 ABI confusion.
- **Use allowlists (`SCMP_ACT_KILL_PROCESS`)** for parser workers instead of blocklists that miss `execveat`, `openat2`, or `io_uring_setup`.
- **Combine Landlock with `ProtectSystem=strict`:** Enforce path confinement in the LSM rather than fragile user-pointer checks.
- **Monitor `SECCOMP` audit events:** Pipe `auditd` `type=SECCOMP` logs to your SIEM to spot unexpected syscall probing early.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
