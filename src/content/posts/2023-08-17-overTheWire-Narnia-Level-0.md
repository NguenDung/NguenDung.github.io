---
title: "OverTheWire Narnia — Level 0"
description: "A step by step tutorial for OverTheWire Narnia Level 0."
pubDate: "2024-05-24"
slug: "overTheWire-Narnia-Level-0"
category: "Pwn"
series: "narnia"
seriesOrder: 0
difficulty: "Intermediate"
tags: ["overthewire", "pwn", "linux", "ssh"]
officialUrl: "https://overthewire.org/wargames/narnia/narnia0.html"
comments: true
readingTime: 4
---

## Login

Log in as **narnia0**.

```bash
ssh narnia0@narnia.labs.overthewire.org -p 2226
# password: narnia0
```

> Why? Each Narnia level is a separate UNIX user. To solve Level 0 you must be the `narnia0` user.

## Task

Log into the game using SSH.
Your goal for this first level is simply to connect to the remote machine successfully.

## A little bit of Theory

* **SSH (Secure Shell Protocol)** opens an encrypted, integrity-protected remote shell session over TCP. Before any password prompt appears, the client and server negotiate protocol parameters, run a cryptographic key exchange (such as ephemeral Elliptic-Curve Diffie-Hellman) to derive symmetric session keys, and let your client check the server's public host key against `~/.ssh/known_hosts`. That Trust-On-First-Use (TOFU) verification stops an active man-in-the-middle from impersonating the wargame host on subsequent logins.
* The typical syntax is:

  ```bash
  ssh <username>@<server> -p <port>
  ```

  Here, `narnia0` is the username, `narnia.labs.overthewire.org` is the host, and `-p 2226` targets custom port `2226` instead of the standard port `22` (running on a high port cuts down automated port-22 scanner traffic and keeps the lab service isolated).
* Once authentication succeeds, `sshd` allocates a pseudo-terminal (`pty`), drops privileges from `root` to `narnia0`'s UID/GID via `setgid()` and `setuid()`, initializes environment variables (`HOME`, `PATH`, `SHELL`), and `exec`s your login shell in `narnia0`'s **home directory** (`~`).
* On Windows you can use **WSL** or **PuTTY**; on Linux/macOS just use the built-in Terminal.

### How the wargame privilege boundary works

Every Narnia level isolates one UNIX user from the next using standard Linux Virtual File System (VFS) discretionary access control (DAC) and **SUID** (`set-user-ID`) binaries:

```text
+------------+   execve("/narnia/narnia0")   +--------------------------+
|  narnia0   | ----------------------------> |  Linux kernel ELF loader |
| (RUID = N) |                               |  checks SUID bit on file |
+------------+                               +--------------------------+
                                                          |
                                               sets EUID = narnia1
                                                          v
+--------------------------+   if bug/condition met   +-------------------+
| /etc/narnia_pass/narnia1 | <----------------------- | process runs with |
| mode 0400, owner narnia1 |                          | EUID = narnia1    |
+--------------------------+                          +-------------------+
```

Each password file under `/etc/narnia_pass/` has `0400` permissions (read-only by owner, zero access for group or others) owned by its respective `narniaN` account, so `narnia0` gets `Permission denied` when trying to read `narnia1`'s password directly. When you execute `/narnia/narnia0`, the challenge binary carries the SUID bit (`-r-sr-x---`), instructing the kernel's `execve()` loader to elevate the process's **Effective UID (EUID)** to the binary owner (`narnia1`) while preserving your **Real UID (RUID)** as `narnia0`. Only if your input satisfies or exploits the program's logic does that elevated process expose `narnia1`'s shell or secret.

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Secure_Shell" target="_blank" rel="noopener">What is SSH? (Wikipedia) </a>
* <a href="https://www.wikihow.com/Use-SSH" target="_blank" rel="noopener">How to use SSH (wikiHow) </a>

---

## Solution

1. Open terminal and run:

```bash
ssh narnia0@narnia.labs.overthewire.org -p 2226
```

2. Enter the given password:

```
narnia0
```

3. Boom 🎉 you’re inside as **narnia0**.

![inspect placeholder](/assets/images/narnia/level-0/inspect.jpg)

At this point nothing else to solve — just confirm you can connect.
The real fun starts at **Level 0 → 1**.

## Environment checks & connection troubleshooting

Before moving on to the first binary challenge, a few quick read-only checks confirm what kind of target system you landed on:

* **`id` and `ls -la /narnia`**: Verify your current `uid`/`gid` (`narnia0`) and inspect which binaries have the `s` (SUID) flag set, which user owns each binary (`narnia1`, `narnia2`, ...), and which group is allowed to execute them (`narnia0` can execute `narnia0`, not `narnia1`).
* **`file /narnia/narnia0` and `readelf -h /narnia/narnia0`**: Confirm the ELF class (32-bit `ELF32` vs 64-bit `ELF64`), endianness (`LSB` little-endian), and machine architecture (`Intel 80386` vs `x86-64`) before making assumptions about pointer size or calling conventions.
* **Connection issues**: If SSH hangs with a timeout, check whether your campus or corporate firewall blocks outbound TCP `2226`. If SSH warns about a changed host key, the lab server was likely rotated — compare the fingerprint or clear the stale entry with `ssh-keygen -R "[narnia.labs.overthewire.org]:2226"`, and pass `ssh -v` if you need to trace where key exchange or authentication stalls.

---

## Defensive takeaway

Wargames intentionally expose vulnerable SUID binaries so you can study memory safety and privilege boundaries safely, whereas production Linux hosts lock down every link in this chain:

* **Hardened SSH**: Production servers disable password login (`PasswordAuthentication no`), enforce Ed25519 key-based authentication, restrict allowed users, and block direct `root` logins (`PermitRootLogin no`).
* **Minimizing SUID surface**: A SUID binary grants *every* privilege of its owner if any bug is reachable before privileges are dropped. Modern Linux distributions avoid SUID root binaries wherever possible, favoring fine-grained **POSIX capabilities** (`setcap`, such as granting only `CAP_NET_BIND_SERVICE` to bind low ports) or isolated systemd services with `NoNewPrivileges=yes`.

---

## Password for Next Level

```
(You don’t need to find it here — OTW provides it: narnia0)
```

---

**That’s it for Level 0! 🎉** It’s purely a login test, but from here we’ll start digging into actual binaries.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)


