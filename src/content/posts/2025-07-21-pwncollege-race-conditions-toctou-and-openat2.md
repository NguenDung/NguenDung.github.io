---
title: "pwn.college — Race Conditions: Eliminating Filesystem TOCTOU with openat2()"
description: "Using O_NOFOLLOW, file-descriptor fstat(), and RESOLVE_NO_SYMLINKS — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-08-19"
slug: "pwncollege-race-conditions-toctou-and-openat2"
category: "Linux"
series: "pwncollege"
seriesOrder: 18
difficulty: "Intermediate"
tags: ["pwncollege", "linux", "race-condition", "priv-esc"]
officialUrl: "https://pwn.college/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Filesystem race conditions are one of those bugs where code looks completely reasonable in a single-threaded review, yet collapses the instant two processes touch the same directory. In this **pwn.college** walkthrough note, we examine why path-based checks (`access()`, `lstat()`) break under concurrency and how `openat2()` eliminates TOCTOU (Time-of-Check to Time-of-Use) vulnerabilities cleanly in modern Linux.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Anatomy of a Filesystem TOCTOU Window

Every time a privileged daemon, SUID helper, or root cron job validates a filesystem path as a string and then performs an operation on that same path string a moment later, it opens a race window. Between the check syscall and the use syscall, the kernel scheduler can preempt the privileged process and let an unprivileged user rename directories or swap a regular file for a symlink.

Even if the gap between `lstat()` and `open()` is measured in microseconds, an attacker running a tight `renameat2(..., RENAME_EXCHANGE)` loop only needs to win the schedule once—or force extra latency by pointing the path into a deep directory tree or slow FUSE/overlay mount.

---

## Classic Anti-Pattern: access() / lstat() Followed by open()

Consider a privileged helper that reads a user-supplied file inside `/tmp/workspace` after checking that it is a regular file owned by the caller:

```c
/* VULNERABLE: two independent path lookups create a race window */
#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>

int read_user_report(const char *path, uid_t caller_uid) {
    struct stat st;
    if (lstat(path, &st) < 0)          /* TIME OF CHECK */
        return -1;
    if (!S_ISREG(st.st_mode) || st.st_uid != caller_uid)
        return -1;

    /* Scheduler preemption here lets an attacker swap `path` for a symlink! */
    return open(path, O_RDONLY);       /* TIME OF USE */
}
```

Tracing the binary with `strace` makes the non-atomic boundary unmistakable—the kernel resolves the string `path` twice across two completely separate syscalls:

```bash
$ strace -e trace=file ./report_helper /tmp/workspace/report.txt
newfstatat(AT_FDCWD, "/tmp/workspace/report.txt", {st_mode=S_IFREG|0644, ...}, AT_SYMLINK_NOFOLLOW) = 0
openat(AT_FDCWD, "/tmp/workspace/report.txt", O_RDONLY) = 3
```

Notice that `O_NOFOLLOW` on `open()` alone only protects the **final** path component. If an intermediate parent directory component (such as `/tmp/workspace/subdir`) is replaced by a symlink between checks, `open(..., O_NOFOLLOW)` will still happily traverse that intermediate symlink!

---

## Eliminating Path Races with openat2() and RESOLVE_NO_SYMLINKS

Linux 5.6 introduced `openat2(2)`, which accepts a `struct open_how` containing granular path-resolution flags enforced atomically inside the kernel VFS layer. Pairing `openat2()` with a pinned directory file descriptor (`dirfd`) and validating metadata via **`fstat(fd, ...)` on the resulting open descriptor** removes the path-based race entirely:

```c
#define _GNU_SOURCE
#include <fcntl.h>
#include <linux/openat2.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <unistd.h>

int safe_open_report(int base_dirfd, const char *rel_path, uid_t expected_uid) {
    struct open_how how = {
        .flags = O_RDONLY | O_NOFOLLOW | O_CLOEXEC,
        .resolve = RESOLVE_BENEATH | RESOLVE_NO_SYMLINKS | RESOLVE_NO_MAGICLINKS,
    };

    int fd = (int)syscall(SYS_openat2, base_dirfd, rel_path, &how, sizeof(how));
    if (fd < 0)
        return -1;

    /* Validate ownership/type on the ALREADY-OPENED inode, never the path */
    struct stat st;
    if (fstat(fd, &st) < 0 || !S_ISREG(st.st_mode) || st.st_uid != expected_uid) {
        close(fd);
        return -1;
    }
    return fd;
}
```

Why each `resolve` flag matters:
- **`RESOLVE_BENEATH`**: Rejects `..` escapes or absolute paths that try to walk above `base_dirfd`.
- **`RESOLVE_NO_SYMLINKS`**: Blocks symlink traversal at *every* path component, closing the intermediate-directory gap that `O_NOFOLLOW` misses.
- **`RESOLVE_NO_MAGICLINKS`**: Blocks `/proc/<pid>/fd/*` style magic-link escapes if procfs is ever reachable.
- **`fstat(fd, &st)`**: Inspects the exact inode pinned by `fd`, meaning even if someone unlinks or replaces the directory entry afterward, our open descriptor still points to the verified file.

---

## Kernel & Application Verification Checklist

Alongside migrating privileged C/Rust tools to `openat2()`, verify that the host kernel itself enables symlink and hardlink protections on world-writable sticky directories like `/tmp` and `/var/tmp`:

```bash
$ uname -r
6.1.0-21-amd64

$ sysctl fs.protected_symlinks fs.protected_hardlinks fs.protected_regular fs.protected_fifos
fs.protected_symlinks = 1
fs.protected_hardlinks = 1
fs.protected_regular = 2
fs.protected_fifos = 2
```

Quick engineering checklist before shipping any privileged file handler:
- Never call `access()`, `stat()`, or `lstat()` on a path before `open()` in a privilege-crossing binary.
- Anchor all untrusted relative paths to an opened, verified directory FD (`O_DIRECTORY | O_PATH`) and pass `RESOLVE_BENEATH | RESOLVE_NO_SYMLINKS` via `openat2()`.
- Use `mkstemp()` or `O_CREAT | O_EXCL` in private `0700` runtime directories (`/run/<service>/`) rather than predictable filenames under `/tmp`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
