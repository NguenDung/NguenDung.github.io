---
title: "pwn.college — Linux Luminarium: File Descriptors, Pipes & Process Trees"
description: "Mastering POSIX file descriptors (0/1/2), shell redirection order, named pipes, environment inheritance, and process lifecycle fundamentals."
pubDate: "2024-04-22"
slug: "pwncollege-linux-luminarium-pipes-and-fds"
category: "Linux"
series: "pwncollege"
seriesOrder: 1
difficulty: "Beginner"
tags: ["pwncollege", "linux", "bash-cli", "permissions", "elf-internals", "sql-injection"]
featured: false
comments: true
readingTime: 5
---

Yahallo! **SuiiKawaii** here! ✨ In pwn.college's Linux Luminarium module, a huge share of early "why didn't my command work?" moments come down to not picturing what the kernel actually does when a shell redirects streams, spawns pipes, and forks child processes. Let's trace file descriptors, `dup2()` ordering, FIFOs, and `O_CLOEXEC` inheritance from the inside out.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Inside a Process's File Descriptor Table

Every running Linux process owns a per-process **file descriptor (FD) table**. An FD is just a small non-negative integer (`0`, `1`, `2`, `3`, ...) acting as an index into that table, pointing to a kernel **open file description** (which tracks the current read/write offset, access mode, and underlying inode, pipe, or socket).

By POSIX convention, shells launch programs with three descriptors already open:
- `0` (`stdin`) — standard input
- `1` (`stdout`) — standard output
- `2` (`stderr`) — standard error

You can inspect these pointers live in `/proc` without attaching a debugger:

```bash
# Inspect open file descriptors and offset/flags for the current shell
ls -l /proc/$$/fd
# lrwx------ 1 hacker hacker 64 Apr 22 10:12 0 -> /dev/pts/0
# lrwx------ 1 hacker hacker 64 Apr 22 10:12 1 -> /dev/pts/0
# lrwx------ 1 hacker hacker 64 Apr 22 10:12 2 -> /dev/pts/0

# Check flags (e.g. O_APPEND, O_CLOEXEC) on FD 1
cat /proc/$$/fdinfo/1
# pos:    0
# flags:  0100002
# mnt_id: 24
```

Knowing that FDs are just table slots makes redirection mechanics immediately click: redirecting is simply changing which kernel object a slot points to via `dup2(oldfd, newfd)` before `execve()`.

---

## Left-to-Right Redirection and `dup2()` Order

Shell redirections are evaluated strictly **left to right** in the child process right before `execve()`. This is why swapping two tokens silently changes where errors go:

```bash
# Case A: Redirects stdout (1) to run.log, then copies FD 1's pointer into FD 2
./probe > run.log 2>&1
# Result: BOTH stdout and stderr land in run.log

# Case B: Copies FD 1's *current* pointer (terminal) into FD 2, THEN points FD 1 to run.log
./probe 2>&1 > run.log
# Result: stdout goes to run.log, while stderr still prints to the terminal!

# Case C: Open custom FD 3 for structured status output without polluting stdout
exec 3> /tmp/status.out
echo "stage=init ok=true" >&3
exec 3>&-   # Close FD 3 cleanly when finished
```

Think of `2>&1` as `dup2(1, 2)`, not "permanently link 2 to whatever 1 becomes later." In Case B, FD 1 still pointed to `/dev/pts/0` when `dup2(1, 2)` ran, so FD 2 inherited the terminal before `> run.log` replaced FD 1.

---

## Pipes, Subshells, and Named FIFOs

An anonymous shell pipe (`cmd1 | cmd2`) asks the kernel for a unidirectional ring buffer via `pipe2(fds, 0)`. The parent shell then forks two children: child 1 runs `dup2(fds[1], 1)` (connecting `stdout` to the write end) and child 2 runs `dup2(fds[0], 0)` (connecting `stdin` to the read end).

Because each pipeline stage runs in its own forked child (a **subshell**), variable assignments inside `cmd1 | while read line` evaporate as soon as the loop ends. Inspecting the process tree makes this fork boundary obvious, and **process substitution** (`< <(...)`) avoids losing parent shell state:

```bash
# Visualize the live pipeline process tree
sleep 5 | cat | wc -l &
pstree -p $!
# bash(4120)---bash(4121)-+-sleep(4122)
#                         |-cat(4123)
#                         `-wc(4124)

# Broken: COUNT stays 0 in parent shell because `while` runs in a pipe subshell
COUNT=0
printf "a\nb\n" | while read -r _; do ((COUNT++)); done
echo "After pipe: $COUNT"          # Prints 0

# Fixed: Process substitution feeds `while` in the current shell
while read -r _; do ((COUNT++)); done < <(printf "a\nb\n")
echo "After proc-sub: $COUNT"      # Prints 2
```

Unlike anonymous pipes, a **named pipe (FIFO)** created with `mkfifo /tmp/chal.fifo` has a filesystem path. Opening the read end blocks until another process opens the write end (unless `O_NONBLOCK` is set), allowing unrelated processes—not just parent/child siblings—to stream bytes without touching disk storage. Also keep per-process limits (`ulimit -n`) in mind so pipe-heavy services never exhaust available descriptors.

---

## File Descriptor Inheritance & `O_CLOEXEC` Leaks

By default, open file descriptors **survive `execve()`**! Only descriptors marked with the `FD_CLOEXEC` flag (or opened with `O_CLOEXEC`) are closed automatically when a process replaces its image with a new binary. In security-sensitive programs—especially setuid helpers or daemon spawners—forgetting `O_CLOEXEC` leaks open secrets, sockets, or lock files directly into untrusted child processes.

```c
#include <fcntl.h>
#include <unistd.h>

int main(void) {
    // BAD: fd 3 remains readable inside /usr/bin/env or a child shell
    int leaked_fd = open("/etc/app/secret.key", O_RDONLY);

    // GOOD: Kernel closes fd 4 atomically during execve()
    int safe_fd = open("/etc/app/secret.key", O_RDONLY | O_CLOEXEC);
    (void)leaked_fd;
    (void)safe_fd;

    char *const argv[] = {"/bin/ls", "/proc/self/fd", NULL};
    char *const envp[] = {"PATH=/usr/bin:/bin", NULL};
    execve("/bin/ls", argv, envp);
    return 1;
}
```

If you run that binary, `/proc/self/fd` inside `/bin/ls` will still list `leaked_fd` alongside `0`, `1`, and `2`, while `safe_fd` vanishes atomically at `execve()`. Always open internal descriptors with `O_CLOEXEC` (and `pipe2(..., O_CLOEXEC)` for internal pipes), scrub environment variables with `envp`, and explicitly verify `/proc/<pid>/fd` whenever reviewing privileged wrapper code.

---

## Thanks for reading!

May your pipelines never deadlock and your descriptors always close cleanly — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
