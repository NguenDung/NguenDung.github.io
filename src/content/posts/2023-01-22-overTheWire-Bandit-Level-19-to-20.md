---
title: "OverTheWire Bandit — Level 19 → 20"
description: "A step by step tutorial for OverTheWire Bandit Level 19 → 20."
pubDate: "2023-05-14"
slug: "overTheWire-Bandit-Level-19-to-20"
category: "Linux"
series: "bandit"
seriesOrder: 20
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "suid", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit20.html"
comments: true
readingTime: 4
---

## Login

Log in as **bandit19** using the password you obtained from Level 18 → 19.

```bash
ssh bandit19@bandit.labs.overthewire.org -p 2220
# password: cGWpMaKXVwDUNgPAVJbWYuGHVn9zl3j8
```

> Why? Each Bandit level is a separate UNIX user. To solve 19 → 20, you must be the `bandit19` user.

## Task

![Task placeholder](/assets/images/bandit/level-19-to-20/task.jpg)

There is a **setuid helper binary** in your home directory: **`bandit20-do`**.
It runs a command **as user `bandit20`**.
The password for the next level is stored in **`/etc/bandit_pass/bandit20`**. Use the helper to read it.

## A little bit of Theory: How SUID Actually Switches Identity

Normally, when your shell runs a program via `fork()` and `execve()`, the new process inherits your user IDs (`uid=11019(bandit19)`). A **setuid (SUID)** executable changes that during `execve()`: when the kernel sees the `04000` mode bit (`s` in the owner-execute slot, e.g. `-rwsr-x---`), it sets the process's **Effective UID (EUID)** and **Saved Set-User-ID (SUID)** to the file's owner (`bandit20`), while leaving the **Real UID (RUID)** as `bandit19`.

```text
  bandit19 shell (RUID=11019, EUID=11019)
         │
         │  execve("./bandit20-do", ...)
         ▼
  kernel checks inode mode (-rwsr-x---, owner=bandit20)
         │
         ├──▶ RUID stays 11019 (bandit19)
         └──▶ EUID becomes 11020 (bandit20)  ──▶ VFS allows reading /etc/bandit_pass/bandit20
```

That distinction between RUID and EUID matters for two practical reasons:

1. **VFS permission checks use EUID:** When `/bin/cat` opens `/etc/bandit_pass/bandit20`, the Linux Virtual File System checks the process's **EUID** (`bandit20`) against the file's owner and mode (`0400` or `0440` owned by `bandit20`), so the `openat()` syscall succeeds even though your RUID is still `bandit19`.
2. **The dynamic linker locks down the environment:** Because `RUID != EUID`, the kernel sets `AT_SECURE=1` in the process's auxiliary vector. That tells `ld.so` to strip dangerous variables such as `LD_PRELOAD` and `LD_LIBRARY_PATH` so an unprivileged caller cannot hijack shared libraries loaded by the privileged binary.
3. **Why wrappers take `<command> [args...]`:** `./bandit20-do` runs whatever binary you pass to it with `bandit20` privileges:

   ```bash
   ./bandit20-do <command> [args...]
   ```

   Note one classic Linux trap: if you try `./bandit20-do /bin/bash`, GNU `bash` notices `EUID != RUID` at startup and **drops EUID back to RUID** unless `-p` (privileged mode) is supplied—or unless the wrapper itself calls `setresuid`/`setreuid` to align RUID with EUID. Passing `/bin/cat` directly avoids any shell privilege-drop surprise.

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Setuid" target="_blank" rel="noopener">setuid (Wikipedia)</a>
* <a href="https://man7.org/linux/man-pages/man1/ls.1.html" target="_blank" rel="noopener">`ls` manual</a> · <a href="https://man7.org/linux/man-pages/man1/id.1.html" target="_blank" rel="noopener">`id` manual</a>

## Solution

1. **Inspect the helper binary**

   ```bash
   ls -l
   ```

   *Why?* You should see `bandit20-do` owned by `bandit20` with the **s** bit set (`rws`) in the owner execute field, meaning `bandit19` (via group `bandit19`) can execute it and gain `bandit20`'s effective privileges.

   ![ls placeholder](/assets/images/bandit/level-19-to-20/ls.jpg)

2. **Read the built-in usage (optional)**

   ```bash
   ./bandit20-do
   # or try a harmless command:
   ./bandit20-do id
   ```

   *Why?* Running without arguments prints the helper's usage message, and `./bandit20-do id` proves the privilege transition works—look for `euid=11020(bandit20)` or `uid=11020(bandit20)` in the output.

   ![usage/id placeholder](/assets/images/bandit/level-19-to-20/id.jpg)

3. **Use the helper to print the password file**

   ```bash
   ./bandit20-do /bin/cat /etc/bandit_pass/bandit20
   ```

   *Why?* We ask `bandit20-do` to execute `/bin/cat` directly **as `bandit20`**, which gives `cat` the effective permissions needed to open `/etc/bandit_pass/bandit20`.

   ![cat placeholder](/assets/images/bandit/level-19-to-20/cat.jpg)

   *Alternative approaches:* Any file-reading binary works if `cat` weren't your pick—for instance `./bandit20-do /usr/bin/head -n 1 /etc/bandit_pass/bandit20` or `./bandit20-do /bin/cp /etc/bandit_pass/bandit20 /tmp/mycopy` (though printing straight to stdout avoids leaving secrets sitting in `/tmp`). You can also inspect the binary metadata first with `stat bandit20-do` or check `ls -l /etc/bandit_pass/bandit20` to confirm why direct reads fail.

4. **Copy the password** (no trailing spaces/newlines).

5. **Log into the next level (bandit20)**

   ```bash
   exit
   ssh bandit20@bandit.labs.overthewire.org -p 2220
   # paste the password you just printed
   ```

## Password

> This is the password from my run; if yours differs, use the one your terminal printed.

```
0qXahG8ZjOVMN9Ghs7iOWsCfZyXOUbYO
```

**Troubleshooting & Pitfalls**

* **“Permission denied” when reading the file** → You forgot to invoke the SUID wrapper and ran plain `cat`, or you spawned an unprivileged subshell that dropped `euid`. Run:

  ```bash
  ./bandit20-do /bin/cat /etc/bandit_pass/bandit20
  ```
* **“No such file or directory”** → Double-check the exact path `/etc/bandit_pass/bandit20` and verify you ran `./bandit20-do` from `~` (your home directory).
* **Helper says “Run a command as another user” and exits** → You didn't pass a command; test `./bandit20-do id` first to confirm execution.
* **Command not found** → Use an **absolute path** (`/bin/cat`) so you aren't relying on `PATH` resolution inside a privileged binary.
* **Accidental `sh` / `bash` privilege drop** → If you tried `./bandit20-do /bin/sh` and `whoami` still printed `bandit19`, the shell saw `euid != ruid` and reset EUID on startup. Pass the target command directly instead of spawning an interactive shell.

## Hardening Note

`bandit20-do` is intentionally vulnerable by design—letting an unprivileged user supply an arbitrary executable to an SUID binary is full privilege escalation. In production systems, real-world equivalents show up whenever an SUID helper or `sudoers` rule lets a caller influence the executed binary, its `PATH`, or arguments to tools listed in GTFOBins (`find -exec`, `vim`, `less`, `tar --checkpoint-action`). To keep privileged helpers safe:

* Never execute user-supplied commands or rely on `system()` / `sh -c` inside SUID programs; hardcode absolute paths and use `execve()` with a sanitized environment.
* Prefer fine-grained Linux **capabilities** (e.g., `CAP_NET_BIND_SERVICE`) or restricted `sudo` rules pinned to exact binary paths and `NOEXEC` where appropriate, rather than broad SUID binaries.
* Audit custom SUID/SGID files periodically with `find / -perm /6000 -type f 2>/dev/null` and remove the setuid bit wherever it isn't strictly required.

---

**Congrats 🎉** You used a setuid helper to execute a command as another user — welcome to **bandit20**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
