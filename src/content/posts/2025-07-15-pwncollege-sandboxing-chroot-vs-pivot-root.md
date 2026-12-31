---
title: "pwn.college — Sandboxing: Why chroot Alone Is Not a Security Boundary"
description: "Combining user namespaces, pivot_root, dropped caps, and seccomp for real isolation — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-08-15"
slug: "pwncollege-sandboxing-chroot-vs-pivot-root"
category: "Linux"
series: "pwncollege"
seriesOrder: 17
difficulty: "Intermediate"
tags: ["pwncollege", "linux", "seccomp", "docker"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ In the **pwn.college** sandboxing module, one of the very first illusions shattered is the idea that `chroot()` equals a container. Today we will examine why `chroot` was never built as a security boundary on Linux, and how modern sandboxes pair `pivot_root()`, namespaces, capability dropping, and `seccomp-bpf` to contain untrusted code properly.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## Sandbox Architecture & What chroot Actually Changes

At the kernel level, `chroot(const char *path)` updates only a single field in the calling process's `fs_struct`: its perceived `/` directory for absolute path resolution. It does **not** create a new mount namespace, does **not** close already-open directory file descriptors, and does **not** restrict processes holding `CAP_SYS_CHROOT` or `CAP_DAC_OVERRIDE`.

Because `chroot` leaves everything else intact—shared `/proc`, shared IPC/PID trees, open file descriptors pointing outside the jail, and full syscall access—a jailed process has multiple well-documented paths out if the caller makes even one setup mistake.

---

## Why chroot Breaks Down as a Security Boundary

The classic failure mode in `chroot`-based sandboxes is forgetting to change the current working directory (`chdir("/")`) and close external directory descriptors before dropping privileges. Notice how path traversal relative to an open file descriptor (`openat`, `fchdir`) operates completely outside the `chroot` root pointer:

```c
/* Anti-pattern: calling chroot() without chdir("/") or closing outer FDs */
#include <fcntl.h>
#include <unistd.h>

void broken_jail(const char *jail_dir) {
    int outer_fd = open("/etc", O_RDONLY | O_DIRECTORY); /* leaked outer FD */
    chroot(jail_dir);
    /* Missing chdir("/") and close(outer_fd)! */
    /* Any relative lookup via "." or fchdir(outer_fd) escapes the new "/" */
}
```

Even if the harness remembers `chdir("/")` and closes extra file descriptors, `chroot` alone still fails whenever:
- A process retains `CAP_SYS_CHROOT` (it can create an inner `mkdir` + `chroot`, leaving its CWD outside and walking `..` to the real root).
- The process can reach `/proc`, network sockets, `ptrace`, or `mount` syscalls in the host namespaces.
- Unpatched setuid binaries inside the jail tree are reachable.

---

## Building Real Isolation: User Namespaces, pivot_root, and Seccomp

Unlike `chroot()`, `pivot_root(new_root, put_old)` actually swaps the root mount of the current **mount namespace** (`CLONE_NEWNS`) and lets you `umount2(..., MNT_DETACH)` the old host filesystem completely. Once detached, there is no underlying host root mount left in that namespace to walk back into.

Here is the minimal kernel isolation sequence used by lightweight sandboxes and container runtimes:

```c
#define _GNU_SOURCE
#include <sched.h>
#include <sys/mount.h>
#include <sys/syscall.h>
#include <unistd.h>

int enter_rootfs(const char *new_root, const char *put_old) {
    if (unshare(CLONE_NEWUSER | CLONE_NEWNS | CLONE_NEWPID) < 0)
        return -1;

    /* Make mounts private so pivot_root does not propagate to the host */
    if (mount(NULL, "/", NULL, MS_REC | MS_PRIVATE, NULL) < 0)
        return -1;

    /* new_root must be a mount point; bind-mounting it onto itself satisfies this */
    if (mount(new_root, new_root, NULL, MS_BIND | MS_REC, NULL) < 0)
        return -1;

    if (syscall(SYS_pivot_root, new_root, put_old) < 0)
        return -1;

    if (chdir("/") < 0)
        return -1;

    /* Detach the old host filesystem completely from the namespace */
    return umount2("/old_root", MNT_DETACH);
}
```

After swapping the filesystem view, a hardened sandbox locks down the kernel attack surface further with `PR_SET_NO_NEW_PRIVS`, drops all capabilities, and installs a strict `seccomp-bpf` allowlist so the sandboxed binary cannot invoke `ptrace`, `bpf`, `unshare`, or raw `socket` calls:

```c
#include <seccomp.h>
#include <sys/prctl.h>

int install_seccomp_allowlist(void) {
    if (prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) < 0)
        return -1;

    scmp_filter_ctx ctx = seccomp_init(SCMP_ACT_KILL_PROCESS);
    if (!ctx) return -1;

    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(read), 0);
    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(write), 0);
    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(exit_group), 0);
    seccomp_rule_add(ctx, SCMP_ACT_ALLOW, SCMP_SYS(brk), 0);

    int rc = seccomp_load(ctx);
    seccomp_release(ctx);
    return rc;
}
```

---

## Verifying Namespace & Syscall Constraints in Practice

Whenever you review a custom sandbox or container runtime, never trust code inspection alone—inspect `/proc/<pid>/status` and `/proc/<pid>/mountinfo` on the live sandboxed child to prove isolation actually took effect:

```bash
$ grep -E "^(Uid|Gid|NoNewPrivs|CapEff|Seccomp):" /proc/$(pgrep -n sandboxed_app)/status
Uid:    65534   65534   65534   65534
Gid:    65534   65534   65534   65534
NoNewPrivs:     1
CapEff: 0000000000000000
Seccomp:        2

$ cat /proc/$(pgrep -n sandboxed_app)/mountinfo
412 411 0:47 / / ro,nosuid,nodev,noexec,relatime - tmpfs tmpfs rw
```

Notice what healthy isolation looks like:
- `NoNewPrivs: 1` prevents any `setuid` binary or file capability from elevating privileges across `execve`.
- `CapEff: 0000000000000000` confirms every Linux capability is cleared.
- `Seccomp: 2` verifies BPF syscall filtering is active (`1` is strict mode, `2` is filter mode).
- `mountinfo` shows `/` is the only filesystem mounted, mounted `ro,nosuid,nodev,noexec`, with zero host bind leaks.

`chroot` still has valid legacy uses for packaging or compatibility, but whenever untrusted code is on the other side of the fence, **mount namespaces + `pivot_root` + dropped capabilities + `seccomp-bpf`** is the minimum viable boundary.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
