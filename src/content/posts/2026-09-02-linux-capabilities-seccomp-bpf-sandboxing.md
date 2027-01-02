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
readingTime: 7
---

Dropping a daemon from `root` to `nobody` feels reassuring until you check what an unprivileged Linux UID can still reach: roughly 350+ kernel syscalls, `io_uring`, `userfaultfd`, `/proc` introspection, and socket families with decades of kernel memory-corruption history. When you are locking down a production parser service or isolating a Pwn challenge runner so a heap exploit cannot pop `/bin/sh`, a single isolation primitive is never enough. Real containment stacks **Capabilities**, **Namespaces**, **Landlock LSM**, and **Seccomp-BPF** so each kernel layer closes the blind spots of the others.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## How the Four Kernel Boundaries Stack

Each mechanism enforces policy at a different point between `userspace` and the kernel subsystem:

```text
Untrusted Worker Process (UID 61422, NoNewPrivs=1)
   │
   ├─► [1. Capabilities & UserNS] ──► Drops CapEff / CapBnd (no CAP_SYS_ADMIN / CAP_NET_RAW)
   │
   ├─► [2. Seccomp-BPF Filter]    ──► Checks arch + syscall nr + scalar args BEFORE dispatch
   │
   ├─► [3. Mount NS / pivot_root] ──► Hides host directory tree
   │
   └─► [4. Landlock LSM Hook]     ──► Enforces inode/path rules inside VFS (even on openat2)
          │
          ▼
   Kernel Subsystem (read/write on permitted fds only)
```

1. **`PR_SET_NO_NEW_PRIVS`:** Once set (`1`), neither `execve` nor `execveat` can ever elevate privileges via `setuid`/`setgid` binaries or file capabilities. It is also the mandatory gate allowing an unprivileged process to install both Landlock rulesets and Seccomp-BPF filters.
2. **Capabilities & Bounding Set:** Linux tracks five distinct capability masks on every task (`Permitted`, `Effective`, `Inheritable`, `Bounding`, and `Ambient`). Because `CAP_SYS_ADMIN` effectively grants root-equivalent power across dozens of kernel subsystems—and dropping only `Effective` leaves `Permitted` intact for shellcode to reclaim via `capset()`—workers should receive privileged sockets via `systemd` socket activation and clear `CapEff`, `CapPrm`, `CapInh`, and `CapBnd` (`PR_CAPBSET_DROP`) down to `0000000000000000`.
3. **Landlock LSM (Linux 5.13+):** Unlike AppArmor or SELinux, Landlock requires zero root privilege or policy daemon. A process opens directory file descriptors, attaches fine-grained permissions (`LANDLOCK_ACCESS_FS_READ_FILE`, `LANDLOCK_ACCESS_FS_WRITE_FILE`), and locks itself and all future children into those subtrees inside VFS hooks. Because `LANDLOCK_RULE_PATH_BENEATH` anchors to an open directory inode rather than a string path, symlink traversal escapes outside the tree are rejected by the kernel—and stacked Landlock rulesets intersect cleanly across nested sandboxes without ever loosening parent restrictions.
4. **Seccomp-BPF:** Runs classic BPF bytecode against `struct seccomp_data` at syscall entry (`tracehook_report_syscall_entry`), terminating or failing any syscall outside an explicit allowlist. When rolling filters out onto complex production runtimes (`glibc`, OpenSSL, Go runtime), audit first with `SCMP_ACT_LOG` or `SCMP_ACT_ERRNO(EPERM)` in staging before switching to `SCMP_ACT_KILL_PROCESS` so a benign `getrandom` or `clock_gettime64` call does not crash-loop healthy workers.

---

## Subtle Bypass Modes That Break Naive Sandboxes

Custom C wrappers and CTF challenge jails repeatedly fall into the same four traps:

- **Missing Seccomp architecture verification (`int 0x80` and x32):** On `x86_64` kernels compiled with `CONFIG_IA32_EMULATION=y`, executing `int 0x80` enters the 32-bit IA32 syscall table where `sys_execve` is `11` instead of `59` and `sys_open` is `5` instead of `2`. Similarly, the x32 ABI sets bit `0x40000000` (`__X32_SYSCALL_BIT`) on syscall numbers. A raw BPF filter checking only `nr == 59` without validating `arch == AUDIT_ARCH_X86_64` at instruction zero is trivially bypassed.
- **Trying to filter file paths in Seccomp-BPF:** `struct seccomp_data` exposes `nr`, `arch`, `instruction_pointer`, and `args[0..5]` strictly as 64-bit integers. BPF cannot safely dereference a `const char *pathname` pointer—and even if it could, a second thread could swap the string in memory between the BPF check and the kernel's `copy_from_user()` (a classic TOCTOU race). Never filter paths in Seccomp; enforce paths in **Landlock** or **mount namespaces**.
- **Leaving `io_uring` reachable:** Allowing `io_uring_setup` lets a compromised thread register submission/completion ring buffers and dispatch file opens, reads, and network connects asynchronously through kernel `io-wq` threads—sidestepping standard per-syscall filters on older kernels or permissive policies. Block `io_uring_setup`, `io_uring_enter`, and `io_uring_register` unless explicitly required.
- **Exposing `clone` / `unshare` with `CLONE_NEWUSER`:** Unprivileged user namespaces grant a fresh `CAP_SYS_ADMIN` inside the new namespace, unlocking large kernel surfaces like `nf_tables` and `overlayfs` mount options. Always set `RestrictNamespaces=yes` or block `unshare`/`clone3` namespace flags in Seccomp.

---

## Multi-Layer Implementation: Systemd + Landlock + libseccomp

For service daemons, start at the `systemd` unit layer so the process spawns inside an isolated mount tree with zero capabilities and native-architecture syscall enforcement:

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

When a worker needs to read configuration or open sockets at startup and then permanently drop access before touching untrusted input, install **Landlock** and **libseccomp** right before entering the parsing loop. Notice how we query `LANDLOCK_CREATE_RULESET_VERSION` first if supporting older LTS kernels, and default Seccomp to `SCMP_ACT_KILL_PROCESS` (which terminates the entire thread group rather than leaving one thread alive via `SCMP_ACT_KILL_THREAD`):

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
    int abi = syscall(SYS_landlock_create_ruleset, NULL, 0, LANDLOCK_CREATE_RULESET_VERSION);
    if (abi < 0) return -1;

    struct landlock_ruleset_attr attr = {
        .handled_access_fs = LANDLOCK_ACCESS_FS_READ_FILE |
                             LANDLOCK_ACCESS_FS_READ_DIR |
                             LANDLOCK_ACCESS_FS_WRITE_FILE
    };
    int ruleset_fd = syscall(SYS_landlock_create_ruleset, &attr, sizeof(attr), 0);
    if (ruleset_fd < 0) return -1;

    int dir_fd = open(allowed_dir, O_PATH | O_CLOEXEC);
    if (dir_fd < 0) { close(ruleset_fd); return -1; }

    struct landlock_path_beneath_attr path_attr = {
        .allowed_access = LANDLOCK_ACCESS_FS_READ_FILE | LANDLOCK_ACCESS_FS_READ_DIR,
        .parent_fd = dir_fd,
    };
    int add_rc = syscall(SYS_landlock_add_rule, ruleset_fd, LANDLOCK_RULE_PATH_BENEATH, &path_attr, 0);
    close(dir_fd);
    if (add_rc != 0) { close(ruleset_fd); return -1; }

    int rc = syscall(SYS_landlock_restrict_self, ruleset_fd, 0);
    close(ruleset_fd);
    return rc;
}

int install_worker_sandbox(const char *data_dir) {
    if (prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) != 0) return -1;
    if (apply_landlock_ro(data_dir) != 0) return -1;

    scmp_filter_ctx ctx = seccomp_init(SCMP_ACT_KILL_PROCESS);
    if (!ctx) return -1;
    // libseccomp pins AUDIT_ARCH_X86_64 by default; deny execve/openat2/io_uring via allowlist
    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(read), 0);
    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(write), 0);
    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(close), 0);
    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(exit_group), 0);
    return seccomp_load(ctx);
}
```

In real parsers you will also permit `brk`/`mmap`/`munmap` (keeping `PROT_EXEC` blocked via `SCMP_CMP` argument masking on `prot`) and `futex`/`rt_sigreturn` so `glibc` allocators and clean exits function normally. Note also how container runtimes (`containerd`/`Docker`) differ from custom worker jails: their default seccomp profile only blocks roughly 40–50 high-risk syscalls (`kexec_load`, `ptrace`, `bpf`, `init_module`) while leaving ~300 syscalls open so arbitrary images boot. If you drop `CAP_NET_RAW`, `CAP_DAC_OVERRIDE`, and `CAP_SYS_CHROOT` in Kubernetes (`securityContext.capabilities.drop: ["ALL"]`) and layer a tightened per-workload Seccomp profile or Landlock jail on top, you shrink that reachable kernel surface dramatically. For multi-process supervisors that must occasionally broker privileged opens on behalf of a worker, Linux 5.0+ also supports `SCMP_ACT_NOTIFY` (`seccomp_unotify`), which pauses the child and hands the syscall metadata over a supervisor file descriptor—though the supervisor itself must guard against pointer TOCTOU by validating paths or opening files inside the child's mount namespace directly.

---

## Live Verification & Runtime Detection

Never trust sandbox configuration without checking `/proc/<pid>/status` and disassembling the active BPF bytecode. `Seccomp: 2` confirms filter mode (`1` is strict mode, `0` is disabled), while zeroed `CapEff` and `CapBnd` prove no residual capability bits survived:

```bash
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

For compiled binaries or CTF jail audits, dump the exact kernel BPF decision tree with `seccomp-tools` and verify line `0000` validates `arch` before branching on `sys_number`:

```bash
seccomp-tools dump ./sandbox

#  line  CODE  JT   JF      K
# =================================
#  0000: 0x20 0x00 0x00 0x00000004  A = arch
#  0001: 0x15 0x00 0x06 0xc000003e  if (A != ARCH_X86_64) goto 0008
#  0002: 0x20 0x00 0x00 0x00000000  A = sys_number
#  0003: 0x15 0x04 0x00 0x00000000  if (A == read) goto 0008
```

In production, every Seccomp violation emits an `auditd` `type=SECCOMP` event containing the UID, executable path, `syscall` number, and `arch`. Shipping `type=SECCOMP` logs (or `SIGSYS` crash telemetry) to your SIEM gives you near-zero-false-positive detection whenever an exploit or misbehaving dependency probes blocked syscalls like `execve`, `socket`, or `io_uring_setup`.

---

## Hardening Summary

- **Lock `NoNewPrivs=1` first:** Guarantee neither `setuid` binaries nor file capabilities can re-escalate privileges across `execve`.
- **Verify architecture in BPF:** Use `SystemCallArchitectures=native` or `libseccomp` so 32-bit `int 0x80` and x32 syscall aliases cannot slip past filters.
- **Prefer strict allowlists (`SCMP_ACT_KILL_PROCESS`):** Blocklists inevitably miss newer interfaces such as `openat2`, `execveat`, `clone3`, and `io_uring_setup`.
- **Enforce paths in VFS, not BPF:** Pair `ProtectSystem=strict` or `pivot_root` with Landlock LSM rather than fragile pointer checks.
- **Alert on `SECCOMP` audit hits:** Treat blocked syscall logs in production as high-severity exploit or regression signals.

**Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
