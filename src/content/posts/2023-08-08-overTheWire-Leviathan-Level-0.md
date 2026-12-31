---
title: "OverTheWire Leviathan — Level 0"
description: "A step by step tutorial for OverTheWire Leviathan Level 0."
pubDate: "2023-11-16"
slug: "overTheWire-Leviathan-Level-0"
category: "Linux"
series: "leviathan"
seriesOrder: 0
difficulty: "Beginner"
tags: ["overthewire", "linux", "ssh", "suid"]
officialUrl: "https://overthewire.org/wargames/leviathan/leviathan0.html"
comments: true
readingTime: 4
---

---

## Login

```bash
ssh leviathan0@leviathan.labs.overthewire.org -p 2223
# password: leviathan0
```

> Each level has its own **username/password**. Passwords are always the solution from the previous level, but for **Level 0**, OTW gives it directly (`leviathan0`).

---

## Objective

The OTW prompt for Level 0 is intentionally minimal — it is an environment check rather than a puzzle.
Our goal is to verify SSH connectivity to the Leviathan host, confirm how level accounts are isolated, and prepare the basic inspection commands we will rely on for the rest of the wargame.

---

## Under the Hood: SSH, Multi-User Isolation, and SUID

* **Non-standard SSH port (`-p 2223`):** Standard SSH servers listen on TCP port `22`, while OverTheWire routes different wargames to separate ports on the lab infrastructure (`2223` for Leviathan). During the handshake, your SSH client verifies the server's public host key against `~/.ssh/known_hosts` (protecting against man-in-the-middle spoofing), negotiates symmetric session encryption, and authenticates `leviathan0`.
* **Kernel user boundaries:** Every Leviathan level (`leviathan0`, `leviathan1`, …) is a distinct unprivileged UNIX account defined in `/etc/passwd` with its own numeric User ID (**UID**), Group ID (**GID**), and home directory. When `sshd` spawns your login shell, the Linux kernel tracks that process's credentials (`ruid`, `euid`, `gid`). Every file read goes through the Virtual File System (**VFS**) permission check, so `leviathan0` cannot read files owned exclusively by `leviathan1`—including the next level's password file.
* **Why Leviathan focuses on SUID binaries:** Unlike Bandit (which focuses on shell fluency and text utilities), Leviathan centers on binary analysis and **SUID** (*Set User ID*) programs. When a binary carries the SUID bit (`04000`, displayed as `s` in the owner execute slot like `-r-sr-x---`), the kernel's `execve()` loader elevates the process's effective UID (**`euid`**) to the file owner while keeping the real UID (**`ruid`**) as the caller:

```text
Normal binary execution:
  caller (ruid=leviathan0) ──execve()──▶ process (ruid=leviathan0, euid=leviathan0)

SUID binary owned by leviathan1:
  caller (ruid=leviathan0) ──execve()──▶ process (ruid=leviathan0, euid=leviathan1)
                                                                       ▲
                                          VFS checks file access using euid
```

Because VFS access checks use **`euid`**, a buggy or overly trusting SUID binary becomes a privilege bridge between one level account and the next.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/ssh.1.html" target="_blank" rel="noopener">Linux man page — ssh(1)</a>
* <a href="https://man7.org/linux/man-pages/man7/credentials.7.html" target="_blank" rel="noopener">Linux man page — credentials(7)</a>

---

## Walkthrough

1. Open terminal and run:

```bash
ssh leviathan0@leviathan.labs.overthewire.org -p 2223
```

2. Enter the given password:

```
leviathan0
```

3. Boom 🎉 you’re inside as **leviathan0**.

![inspect placeholder](/assets/images/leviathan/level-0/inspect.jpg)

At this point there is no hidden file or binary to exploit yet — just confirm your shell session is active and responsive. If this is your very first SSH connection to `leviathan.labs.overthewire.org`, OpenSSH will prompt you to verify and cache the server's host key fingerprint in `~/.ssh/known_hosts` before asking for the password. Once authenticated, your shell lands in `/home/leviathan0` with standard unprivileged permissions, while the target credentials for every level live in `/etc/leviathan_pass/` and remain readable only by their matching user UIDs.
The real recon starts at **Level 0 → 1**.

---

## Companion Recon Checks

Once you land in a fresh UNIX environment, running a quick read-only baseline helps you map out where you stand before touching anything:

* **`id`** — confirms your current `uid`, `gid`, and supplementary groups so you know which group-owned directories you can traverse.
* **`ls -la`** — shows hidden dotfiles (`.backup`, `.profile`, `.bashrc`) and full permission strings rather than hiding entries starting with `.`.
* **`stat <path>`** — prints the exact octal mode (e.g., `0750` or `4750`), inode number, and ownership metadata without guessing from symbolic flags.
* **`uname -a`** — checks kernel version and CPU architecture (`x86_64` vs `i386`), which matters later when disassembling binaries or checking calling conventions.

If an SSH connection drops or stalls on the first try, verify you included `-p 2223` (omitting `-p` defaults to port `22`, which will time out or hit the wrong service) and check that you typed `leviathan0` in lowercase.

---

## Hardening Note: Least Privilege from the First Shell

Even on an entry-level login, two defensive design principles are already doing work behind the scenes:

1. **Account compartmentalization:** Giving each level its own UID ensures that compromising or logging into `leviathan0` does not automatically expose `leviathan1`'s home directory or `/etc/leviathan_pass/leviathan1`. Real multi-tenant servers isolate applications under dedicated service accounts (`www-data`, `postgres`, etc.) for the exact same reason.
2. **SSH authentication posture:** Lab servers keep password login enabled for convenience, whereas production systems disable `PasswordAuthentication`, enforce Ed25519 or hardware-backed SSH keys, restrict `PermitRootLogin`, and audit supplementary group memberships so an initial shell cannot read sensitive backups belonging to another user.

---

## Password for Next Level

```
(You don’t need to find it here — OTW provides it: leviathan0)
```

---

Level 0 is strictly the connectivity baseline; the actual file-permission recon begins in **Level 0 → 1**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)


