---
title: "pwn.college — Concurrency Bugs, TOCTOU Races & Atomic File Operations"
description: "Why check-then-use filesystem logic (access followed by open) fails under concurrency and how openat, O_NOFOLLOW, and fstat eliminate TOCTOU."
pubDate: "2025-03-25"
slug: "pwncollege-race-conditions-and-atomic-file-ops"
category: "Pwn"
series: "pwncollege"
seriesOrder: 6
difficulty: "Intermediate"
tags: ["pwncollege", "race-condition", "linux", "permissions", "pwn", "sql-injection"]
featured: false
comments: true
readingTime: 5
---

Halloo — **SuiiKawaii** here! 💙✨ Today we're digging into **pwn.college — Concurrency Bugs, TOCTOU Races & Atomic File Operations**, looking closely at why pathname-based checks break down under preemption and how descriptor-relative Linux syscalls close the race window completely.

![Suisei Linux](/assets/images/advice/linux.gif)

---

## Why Path Resolution Fails Under Concurrency

A Time-of-Check to Time-of-Use (**TOCTOU**) vulnerability appears whenever a privileged program validates a filesystem path in one system call and operates on that same path string in a subsequent system call. On Linux, pathnames are not immutable object references—they are mutable pointers inside directory entries (`dentry` cache) that unprivileged processes can rebind between syscalls.

Consider a classic SUID-root helper or privileged worker daemon that verifies whether the caller owns a file before reading it. Between the moment `access()` or `lstat()` returns to user space and the moment `open()` enters the kernel, the scheduler can preempt the privileged thread or run an attacker thread concurrently on another CPU core. If the target directory is writable by the unprivileged user, the path string can be swapped from a harmless regular file to a symlink pointing at `/etc/shadow` or a sensitive key file.

---

## Anatomy of a Vulnerable Check-Then-Use Pattern

Here is the textbook anti-pattern seen across legacy C utilities and CTF challenges:

```c
#include <fcntl.h>
#include <stdio.h>
#include <unistd.h>

int read_user_note(const char *path) {
    char buf[256];
    // CHECK: resolves `path` using real UID/GID (not effective UID)
    if (access(path, R_OK) != 0) {
        perror("access denied");
        return -1;
    }

    // <-- RACE WINDOW: scheduler preemption or concurrent rename/symlink swap

    // USE: resolves `path` a second time under euid=0
    int fd = open(path, O_RDONLY);
    if (fd < 0) return -1;

    ssize_t n = read(fd, buf, sizeof(buf) - 1);
    if (n > 0) write(STDOUT_FILENO, buf, (size_t)n);
    close(fd);
    return 0;
}
```

Tracing a single execution with `strace -f -e trace=file` makes the two separate VFS lookups immediately visible:

```text
$ strace -e trace=faccessat2,openat ./note_reader /tmp/work/note.txt
faccessat2(AT_FDCWD, "/tmp/work/note.txt", R_OK) = 0
openat(AT_FDCWD, "/tmp/work/note.txt", O_RDONLY) = 3
```

Because `faccessat2` and `openat` are independent syscalls accepting string pointers, the kernel walks `/tmp/work/note.txt` twice. Even if the program calls `lstat()` first to reject symlinks, an attacker only needs to replace a regular file with a symlink (or swap two directories via `renameat2`) inside that microsecond window.

---

## Shrinking or Winning the Race Window in Lab Verification

In lab environments like pwn.college, defenders and researchers verify TOCTOU exposure by testing whether path swaps work deterministically under load. Linux provides `renameat2(..., RENAME_EXCHANGE)` to atomically swap two directory entries in a single kernel operation without ever leaving a missing-file gap (`ENOENT`).

Notice why `RENAME_EXCHANGE` makes check-then-use defenses brittle:
- Naive `access()` followed by `open()` never sees a failed lookup; `open()` simply opens whichever inode happens to sit at that path on that cycle.
- Even adding `usleep()` jitter or retrying on `ENOENT` in user space cannot stop an atomic dentry swap if the directory itself is user-writable.
- Worse, if a parent directory component (`/tmp/work`) is replaced with a symlink to `/etc`, even `O_NOFOLLOW` on the final leaf filename (`note.txt`) does not protect intermediate directory traversal unless every parent handle is pinned.

---

## Descriptor-Relative Atomic Patterns (`openat`, `O_NOFOLLOW`, `fstat`)

The only durable fix is to **open first without following symlinks, pin the directory descriptor, and inspect the open file descriptor** (`fstat`, `fchown`, `fchmod`) rather than re-resolving path strings:

```c
#define _GNU_SOURCE
#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>

int safe_open_regular(int dirfd, const char *filename, uid_t expected_uid) {
    // Open pinned to dirfd; refuse symlinks at the final component
    int fd = openat(dirfd, filename, O_RDONLY | O_NOFOLLOW | O_CLOEXEC);
    if (fd < 0) return -1;

    struct stat st;
    if (fstat(fd, &st) != 0) {
        close(fd);
        return -1;
    }

    // Validate the actual opened inode, not a pathname
    if (!S_ISREG(st.st_mode) || st.st_uid != expected_uid) {
        close(fd);
        return -1;
    }

    return fd;
}

int safe_atomic_write(int dirfd, const char *target, const void *data, size_t len) {
    // Create an unnamed inode directly in the target filesystem
    int tmpfd = openat(dirfd, ".", O_TMPFILE | O_RDWR | O_CLOEXEC, 0600);
    if (tmpfd < 0) return -1;

    if (write(tmpfd, data, len) != (ssize_t)len) {
        close(tmpfd);
        return -1;
    }

    // Link atomically only if target does not exist (or pair with renameat2)
    char proc_path[64];
    snprintf(proc_path, sizeof(proc_path), "/proc/self/fd/%d", tmpfd);
    int rc = linkat(AT_FDCWD, proc_path, dirfd, target, AT_SYMLINK_FOLLOW);
    close(tmpfd);
    return rc;
}
```

When writing files inside shared directories, pairing `O_CREAT | O_EXCL` (or `O_TMPFILE`) with `openat()` prevents pre-planted symlink or hardlink hijacking. If you also need to drop privileges before touching user files, temporarily switching `seteuid(caller_uid)` / `setegid(caller_gid)`—or running a separate unprivileged worker process—ensures the kernel itself enforces DAC permissions on every lookup.

---

## Kernel Protections & Audit Checklist

Modern Linux kernels mitigate a large class of `/tmp` symlink and hardlink races via sysctl knobs, though they never excuse TOCTOU bugs inside application code:

```bash
$ sysctl fs.protected_symlinks fs.protected_hardlinks fs.protected_regular fs.protected_fifos
fs.protected_symlinks = 1
fs.protected_hardlinks = 1
fs.protected_regular = 2
fs.protected_fifos = 2
```

Before signing off on any privileged file-handling code:
- **Pin parent directories:** Open parent directories with `O_DIRECTORY | O_PATH` (or `O_RDONLY | O_NOFOLLOW`) and pass `dirfd` into `openat()`, `fstatat(..., AT_SYMLINK_NOFOLLOW)`, and `unlinkat()`.
- **Replace `*stat`/`access` pairs:** Never call `stat()`, `lstat()`, or `access()` before `open()`. Open with `O_NOFOLLOW | O_CLOEXEC`, then call `fstat(fd, &st)`.
- **Verify temporary file creation:** Audit C/C++ codebases for `mktemp()` or `tempnam()` and replace them with `mkstemp()` or `O_TMPFILE`.
- **Keep kernel protections enabled:** Verify `fs.protected_symlinks=1`, `fs.protected_hardlinks=1`, and `fs.protected_regular=2` across production hosts.

Thanks for reading — **Otsumachi!!** 💙☄️✨

![Suisei Bye](/assets/images/advice/suihi.gif)
