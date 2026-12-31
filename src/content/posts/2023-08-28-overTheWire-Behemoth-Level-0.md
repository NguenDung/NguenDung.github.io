---
title: "OverTheWire Behemoth — Level 0"
description: "A step by step tutorial for OverTheWire Behemoth Level 0."
pubDate: "2024-08-04"
slug: "overTheWire-Behemoth-Level-0"
category: "Pwn"
series: "behemoth"
seriesOrder: 0
difficulty: "Intermediate"
tags: ["overthewire", "pwn", "linux", "ssh", "suid"]
officialUrl: "https://overthewire.org/wargames/behemoth/behemoth0.html"
comments: true
readingTime: 4
---

## Login

For Behemoth, the server details are:

```bash
ssh behemoth0@behemoth.labs.overthewire.org -p 2221
# password: behemoth0
```

*Username:* `behemoth0`
*Host:* `behemoth.labs.overthewire.org`
*Port:* `2221`
*Password:* `behemoth0`

---

## Task

Level 0 is the warm-up and environment setup step. The only objective is to authenticate over SSH into the Behemoth wargame server as the unprivileged `behemoth0` user. From here, every subsequent level follows a classic UNIX privilege-escalation loop: inspect a `setuid` binary owned by the next level's user, understand how it validates input or handles memory, and read the next credential from `/etc/behemoth_pass/`.

---

## A little bit of Theory

* **SSH (Secure Shell)** provides an encrypted, authenticated terminal session over an untrusted network. Unlike legacy protocols such as Telnet or rlogin, SSH negotiates session keys via Diffie-Hellman key exchange, verifies the server's cryptographic identity, and encrypts all keystrokes and terminal output. On your first connection to `behemoth.labs.overthewire.org:2221`, SSH applies **Trust On First Use (TOFU)**, showing the host key fingerprint and saving it to `~/.ssh/known_hosts` after you type `yes`. On every later login, your client checks that key automatically to warn if the remote endpoint changed unexpectedly.

* General syntax:

  ```bash
  ssh <username>@<host> -p <port>
  ```

* Here:

  * `behemoth0` = username
  * `behemoth.labs.overthewire.org` = host
  * `-p 2221` = custom port for Behemoth

Once logged in, you start in `/home/behemoth0` with standard unprivileged user permissions (`uid` matching `behemoth0`). Each level in Behemoth corresponds to a separate local UNIX account (`behemoth0`, `behemoth1`, `behemoth2`, ...), and the password files in `/etc/behemoth_pass/` are readable only by their matching user.

```
[SSH session: uid=behemoth0]
       |
       +--> cat /etc/behemoth_pass/behemoth1  --> Permission denied (owner: behemoth1)
       |
       +--> exec /behemoth/behemoth0 (SUID bit set, owner: behemoth1)
                 |
                 v
        [Kernel VFS sets euid=behemoth1] --> passes check --> shell / file access as behemoth1
```

When the Linux kernel's Virtual File System (VFS) executes a binary with the **set-user-ID (SUID)** bit (`04755` / `-rwsr-xr-x`), `execve()` elevates the process's **effective user ID (`euid`)** to the executable's owner (`behemoth1`) while keeping the **real user ID (`uid`)** as `behemoth0`. That temporary privilege boundary is what each Behemoth binary puts under the microscope.

**Further reading:**

* <a href="https://overthewire.org/wargames/behemoth/" target="_blank" rel="noopener">Behemoth official page ↗</a>
* <a href="https://en.wikipedia.org/wiki/Secure_Shell" target="_blank" rel="noopener">SSH (Wikipedia) ↗</a>

---

## Solution

1. **Open a terminal**
   Works on macOS/Linux. On Windows, use PowerShell/WSL/PuTTY.

2. **Run the SSH command:**

   ```bash
   ssh behemoth0@behemoth.labs.overthewire.org -p 2221
   ```

   → This starts a secure session as user **behemoth0**.

3. **First-time connection:**
   You’ll be asked to trust the host key. Type `yes`.

4. **Enter the password:**

   ```
   behemoth0
   ```

   (Note: input is hidden for security, just type it in.)

   ![SSH](/assets/images/behemoth/level-0/ssh.jpg)

5. **Verify login:**
   You should see something like:

   ```bash
   behemoth0@behemoth:~$
   ```

   Confirm with:

   ```bash
   whoami   # should print: behemoth0
   pwd      # should print: /home/behemoth0
   ```

6. **Disconnect when done:**

   ```bash
   exit
   ```

---



## Inspecting the workspace before Level 1

Before touching the first binary, a quick read-only reconnaissance pass with standard POSIX utilities maps out the privilege boundary and installed toolchain:

* `id` reports your real and effective UID/GID (`uid`, `gid`, and groups), which is clearer than `whoami` once SUID elevation happens.
* `ls -la /behemoth` shows file ownership and mode bits (`-rwsr-x---` or `-rwsr-xr-x`)—the lowercase `s` in the owner execute slot marks the SUID bit.
* `file /behemoth/behemoth0` identifies the ELF binary format (32-bit x86 in Behemoth), dynamic linking, and whether symbols were stripped.
* `ls -la /etc/behemoth_pass` verifies that each password file is locked down to its corresponding user account.

---



## Troubleshooting Quick Tips

* `ssh: connect to host ... port 2221: Connection timed out` → Check firewall/internet; campus or corporate networks often block outbound non-standard TCP ports like `2221`. Run `ssh -vvv behemoth0@behemoth.labs.overthewire.org -p 2221` to pinpoint whether the TCP handshake, key exchange, or authentication stalls.
* `Permission denied` → Double-check username (`behemoth0`) and password (`behemoth0`), and check for accidental trailing spaces or caps lock when pasting.
* `Host key verification failed` → The server's host key changed since your last login. Inspect the flagged line in `~/.ssh/known_hosts` and remove only that stale entry cleanly with `ssh-keygen -R "[behemoth.labs.overthewire.org]:2221"`.

---

## Hardening note: SSH posture and SUID trust boundaries

OverTheWire intentionally enables password authentication on port `2221` so students can log in using shared level credentials. On production Linux infrastructure, two defensive rules apply:

* **Disable password logins in `sshd_config`:** Production servers enforce public-key authentication (`PasswordAuthentication no`, `PermitRootLogin no`) with Ed25519 keys, removing credential-stuffing and brute-force exposure.
* **Minimize SUID executables:** Modern distributions avoid SUID binaries wherever possible because a single memory or logic flaw inside an SUID program grants local users the owner's privileges. Instead, services rely on fine-grained **Linux capabilities** (such as `CAP_NET_BIND_SERVICE`) or narrow `sudo` / isolated IPC boundaries.

---

**Congrats 🎉** You’ve successfully logged into **Behemoth Level 0**.
Next, we’ll start playing with actual binaries 👾

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

