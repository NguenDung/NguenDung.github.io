---
title: "pwnable.kr — input: Mastering Process argv, envp, Pipes & Sockets"
description: "Understanding every IPC channel a Linux process receives at execve() — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-06-13"
slug: "pwnable-input-argv-env-pipes-and-sockets"
category: "Linux"
series: "pwnable"
seriesOrder: 3
difficulty: "Intermediate"
tags: ["pwnable", "linux", "elf-internals", "sockets"]
officialUrl: "https://pwnable.kr/"
featured: false
comments: true
readingTime: 5
---

Konmachi! **SuiiKawaii** here — today we are dissecting the classic `input` challenge from **pwnable.kr**, which is one of the best hands-on exercises ever written for understanding Linux process startup and IPC channels. Instead of memory corruption, it tests whether you truly control every input vector a binary receives across `execve()`, inherited file descriptors, environment variables, working files, and loopback sockets.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## Challenge Context: Five Stages of Process Input

When the Linux kernel loads an ELF binary via `execve(pathname, argv, envp)`, the new process does not start in an empty vacuum. It inherits an argument vector, an environment array, an open file descriptor table, a current working directory (`cwd`), and network namespace bindings. The `input` binary gates access behind five sequential stages—each isolating one of those Linux primitives:

| Stage | Kernel / IPC Mechanism | What the Binary Checks |
|---|---|---|
| **Stage 1 (`argv`)** | `execve()` argument array | Exact `argc == 100` and specific indices (`argv['A']`, `argv['B']`, `argv['C']`) including raw `\x00` bytes inside an argument |
| **Stage 2 (`stdio`)** | Inherited File Descriptors `0` & `2` | Exact 4-byte sequences read from `stdin` (FD 0) and `stderr` (FD 2) |
| **Stage 3 (`env`)** | `execve()` environment block | Presence of a non-printable key/value pair inside `envp` (`getenv()`) |
| **Stage 4 (`file`)** | Working directory & `fopen()` | Reading a specific relative filename (`\x0a`) in `cwd` |
| **Stage 5 (`network`)** | IPv4 TCP socket (`AF_INET`) | Listening on a port passed via `argv['C']` and verifying a 4-byte handshake |

---

## Why Interactive Shells Struggle Here

If you try to satisfy these five checks straight from an interactive Bash prompt, you hit immediate roadblocks:

1. **NUL-byte truncation in shells:** C strings terminate at `0x00`, and Bash command substitutions strip NUL bytes when building `argv` or `envp`. Wait—can an `argv` element *equal* `"\x00"` (an empty C string of length 0, i.e., `""`)? Yes! In C, `strcmp(argv[i], "\x00")` compares against an empty string whose first byte is `0x00`. Passing `""` in `argv` works cleanly when constructed via an explicit array rather than word-splitting.
2. **Separating `stdin` and `stderr`:** A normal shell pipe (`cmd | target`) only feeds FD `0`. Feeding distinct byte streams to both FD `0` and FD `2` simultaneously requires creating two OS `pipe()` pairs (or redirecting FD `2` from a separate pipe/file) before calling `execve()`.
3. **Working directory hygiene:** Because Stage 4 opens a relative path in the process's `cwd`, launching the binary from a read-only directory fails unless you run inside a temporary writable directory (and symlink any required flag file in a lab environment).

---

## Step-by-Step Reference Harness in Python

In Python, `os.pipe()` and `subprocess.Popen` let us orchestrate every stage cleanly without fighting shell quoting or terminal echo. Notice how `pass_fds` explicitly keeps the read ends of our pipes open across `execve()`, while `os.dup2` or `stdin`/`stderr` keyword arguments wire them directly to FDs `0` and `2`:

```python
#!/usr/bin/env python3
"""Educational harness demonstrating explicit argv, envp, pipes, and TCP IPC."""
import os
import socket
import subprocess
import tempfile
import time

# 1. Construct a 100-element argv array (index 0..99)
argv = ["A"] * 100
argv[ord("A")] = ""             # "\x00" as an empty C-string
argv[ord("B")] = "\x20\x0a\x0d" # space, LF, CR without shell mangling
argv[ord("C")] = "55555"        # loopback port for Stage 5

# 2. Construct explicit pipes for FD 0 (stdin) and FD 2 (stderr)
stdin_r, stdin_w = os.pipe()
stderr_r, stderr_w = os.pipe()

os.write(stdin_w, b"\x00\x0a\x00\xff")
os.write(stderr_w, b"\x00\x0a\x02\xff")
os.close(stdin_w)
os.close(stderr_w)

# 3. Isolate envp with non-printable key/value (avoiding shell export quirks)
custom_env = {"\xde\xad\xbe\xef": "\xca\xfe\xba\xbe"}

with tempfile.TemporaryDirectory() as workdir:
    # 4. Prepare the relative file expected in cwd
    with open(os.path.join(workdir, "\x0a"), "wb") as f:
        f.write(b"\x00\x00\x00\x00")

    proc = subprocess.Popen(
        ["./input_lab", *argv[1:]],
        executable="./input_lab",
        stdin=stdin_r,
        stderr=stderr_r,
        env=custom_env,
        cwd=workdir,
    )
    os.close(stdin_r)
    os.close(stderr_r)

    # 5. Connect to localhost on the port configured in argv['C']
    time.sleep(0.2)
    with socket.create_connection(("127.0.0.1", 55555), timeout=3.0) as sock:
        sock.sendall(b"\xde\xad\xbe\xef")

    proc.wait(timeout=5)
```

Notice the subtle detail in `subprocess.Popen`: passing `argv[0]` explicitly via `executable` + `["./input_lab", *argv[1:]]` (or passing `argv[0]` as `"A"` when `executable` points to the binary path) preserves `argc == 100` while giving you total control over `argv[0]`.

---

## Verifying File Descriptors & Process Boundaries in a Lab

When debugging IPC wiring on Linux, `/proc/<pid>/fd`, `strace`, and `ss` give you ground-truth visibility into what the child process actually received from the kernel:

```bash
# Trace execve arguments, environment count, and fd reads in a local lab binary
strace -f -e trace=execve,read,openat,bind,accept ./input_harness.py

# Inspect open file descriptors and listening sockets for a running PID
ls -la /proc/$PID/fd
ss -tlpn 'sport = :55555'
```

---

## Defensive Engineering Takeaways

Understanding how `input` stitches together five OS channels highlights real-world security pitfalls that break privileged Linux services (`setuid` binaries, `systemd` helpers, and container entrypoints):

- **Never trust `argv[0]` or `cwd` in privileged binaries:** Callers control `argv[0]` and `cwd` completely across `execve()`. Use `readlink("/proc/self/exe", ...)` or fixed absolute paths instead of opening relative files in `cwd`.
- **Sanitize `envp` across privilege boundaries:** `glibc` strips dangerous variables like `LD_PRELOAD` and `IFS` for `AT_SECURE` transitions (`setuid`), yet application-level environment variables (`PATH`, `HOME`, `PYTHONPATH`, `OPENSSL_CONF`) still alter behavior unless explicitly scrubbed with `clearenv()` or `execve()` allowlists.
- **Close unexpected file descriptors with `O_CLOEXEC`:** Child processes inherit open descriptors by default. Always open sensitive files/sockets with `FD_CLOEXEC` (`SOCK_CLOEXEC`, `O_CLOEXEC`) or `close_range()` before spawning untrusted subprocesses so file handles do not leak across boundaries:

```c
#include <fcntl.h>
#include <unistd.h>

int open_protected_socket_or_file(const char *path) {
    /* O_CLOEXEC atomically closes this FD across any subsequent execve() */
    int fd = open(path, O_RDONLY | O_CLOEXEC);
    if (fd >= 0) {
        /* Defensive belt-and-suspenders when spawning legacy helpers */
        fcntl(fd, F_SETFD, FD_CLOEXEC);
    }
    return fd;
}
```
- **Separate `stderr` diagnostics from protocol inputs:** Never assume `stderr` is a TTY or write-only sink—a parent process can attach a pipe or file to FD `2` just as easily as FD `0`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
