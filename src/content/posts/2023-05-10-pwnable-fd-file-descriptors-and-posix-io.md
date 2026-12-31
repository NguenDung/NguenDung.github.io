---
title: "pwnable.kr — fd: POSIX File Descriptors & Standard Input Internals"
description: "How UNIX file descriptors 0/1/2 map to stdin, stdout, and read() syscalls — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-05-28"
slug: "pwnable-fd-file-descriptors-and-posix-io"
category: "Pwn"
series: "pwnable"
seriesOrder: 1
difficulty: "Beginner"
tags: ["pwnable", "pwn", "elf-internals", "linux"]
officialUrl: "https://pwnable.kr/"
featured: false
comments: true
readingTime: 4
---

Konmachi!! **SuiiKawaii** here! 👋✨ `fd` is the classic very first challenge on **pwnable.kr**, and for good reason: before you ever touch stack overflows or ROP chains, you have to understand how Linux processes actually talk to files, pipes, and terminals through **POSIX file descriptors**. Let's inspect the binary, trace the underlying `read()` syscall, and see how a single integer argument bridges user input into privileged execution.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## 1. Challenge Context & Initial Inspection

After connecting to the challenge host, listing the home directory reveals three files: a setuid binary `fd`, its C source `fd.c`, and a `flag` file owned by `fd_pwn` that our unprivileged user cannot read directly:

```bash
fd@pwnable:~$ ls -la
total 24
drwxr-x---   5 root   fd     4096 ...
-r-sr-x---   1 fd_pwn fd     7322 ... fd
-rw-r--r--   1 root   root    418 ... fd.c
-r--r-----   1 fd_pwn root     50 ... flag
```

Because `fd` carries the `setuid` bit (`-r-sr-x---`) owned by `fd_pwn`, executing `./fd` temporarily elevates the effective UID (`euid`) to `fd_pwn`, granting access to `flag` *if* we satisfy the program's control flow. Inspecting `fd.c` shows the exact logic:

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

char buf[32];

int main(int argc, char* argv[], char* envp[]) {
    if (argc < 2) {
        printf("pass argv[1] a number\n");
        return 0;
    }
    int fd = atoi(argv[1]) - 0x1234;
    int len = 0;
    len = read(fd, buf, 32);
    if (!strcmp("LETMEWIN\n", buf)) {
        printf("good job :)\n");
        system("/bin/cat flag");
        exit(0);
    }
    printf("learn about Linux file IO\n");
    return 0;
}
```

---

## 2. Root Cause: POSIX File Descriptors & `read()`

Every Linux process maintains a **file descriptor table** in kernel space (`files_struct`). By POSIX convention, when a shell spawns a process, three descriptors are already open before `main()` even starts:

| File Descriptor | Standard Stream | Kernel Role |
|---|---|---|
| `0` | `stdin` | Standard input (keyboard or piped upstream output) |
| `1` | `stdout` | Standard output |
| `2` | `stderr` | Standard error |

Notice what `fd.c` does:
1. It parses `argv[1]` with `atoi()` and subtracts `0x1234` (`4660` in decimal).
2. It passes the resulting integer directly as the first argument to `read(fd, buf, 32)`.
3. If `buf` equals `"LETMEWIN\n"`, it executes `/bin/cat flag`.

If we pass an arbitrary number like `1`, `fd` becomes `1 - 4660 = -4659`, which is an invalid descriptor—`read()` fails immediately with `-1` (`EBADF`), leaving the global `.bss` buffer `buf` zeroed so `strcmp()` fails. However, if we pass **`4660`** (`0x1234`), the subtraction evaluates to **`0`** (`stdin`). Suddenly `read(0, buf, 32)` blocks and waits for us to type or pipe bytes straight into `buf`!

---

## 3. Tracing the Syscall & Solving Cleanly

We can verify how the kernel handles both a bad argument and `4660` using `strace` on a local lab build of the same source:

```bash
$ strace -e trace=read ./fd_local 100
read(-4560, 0x404060, 32)               = -1 EBADF (Bad file descriptor)
learn about Linux file IO

$ printf "LETMEWIN\n" | strace -e trace=read ./fd_local 4660
read(0, "LETMEWIN\n", 32)               = 9
good job :)
```

Notice the exact string comparison: `strcmp("LETMEWIN\n", buf)` expects the trailing newline (`\n`, `0x0a`). Pressing `Enter` interactively or piping with `printf "LETMEWIN\n"` / `echo "LETMEWIN"` supplies the exact 9 bytes `LETMEWIN\n`, followed by zero bytes already residing in the uninitialized global `.bss` array `buf[32]`:

```bash
fd@pwnable:~$ python3 -c 'print("LETMEWIN")' | ./fd 4660
good job :)
<redacted_flag>
```

*(Bonus detail: On an interactive PTY where `stdin`, `stdout`, and `stderr` are all opened `O_RDWR`, passing `4661` (`fd = 1`) or `4662` (`fd = 2`) can also read from the terminal, though `4660` (`fd = 0`) works universally across both PTYs and pipes.)*

---

## 4. Defensive Takeaways for C & Setuid Binaries

Even in a beginner puzzle, `fd.c` illustrates three dangerous C patterns that frequently escalate into real vulnerabilities in privileged utilities:

- **Never derive file descriptors from untrusted input:** Passing user-controlled arithmetic into `read()`/`write()` can let an attacker target inherited open descriptors (`3`, `4`, etc.) leaked across `execve` without `O_CLOEXEC`. Always set `FD_CLOEXEC` (`open(..., O_CLOEXEC)`) on internal descriptors and hardcode `STDIN_FILENO` when reading from standard input.
- **Check `read()` return values and null-terminate explicitly:** `read()` returns `-1` on error and does *not* append `'\0'`. Always validate `ssize_t n = read(...)` with `n > 0` before string comparison.
- **Avoid `atoi()` and `system()` in setuid binaries:** `atoi()` silently returns `0` on invalid strings; use `strtol()` with `errno` and `endptr` validation, and replace `system("/bin/cat ...")` with direct file I/O or `execve` using cleared environments and dropped privileges.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
