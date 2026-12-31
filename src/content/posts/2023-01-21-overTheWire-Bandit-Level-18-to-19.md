---
title: "OverTheWire Bandit — Level 18 → 19"
description: "A step by step tutorial for OverTheWire Bandit Level 18 → 19."
pubDate: "2023-05-10"
slug: "overTheWire-Bandit-Level-18-to-19"
category: "Linux"
series: "bandit"
seriesOrder: 19
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "ssh", "permissions"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit19.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit18** using the password you obtained from Level 17 → 18.

```bash
ssh bandit18@bandit.labs.overthewire.org -p 2220
# password: x2gLTTjFwMOhQ8oWNbMN362QKxfRqGlO
```

> Why? Each Bandit level is a separate UNIX user. To solve 18 → 19, you must be the `bandit18` user.

## Task

![Task placeholder](/assets/images/bandit/level-18-to-19/task.jpg)

The password for the next level is stored in a file called **`readme`** in the home directory.
**Problem:** Someone modified **`.bashrc`** to **log you out immediately** on SSH login.

## Shell Startup Mechanics: Why `.bashrc` Fires (and When It Bypasses)

When you run `ssh bandit18@...` with no command, `sshd` allocates a pseudo-terminal (PTY) and spawns your login shell as `-bash` (an **interactive login shell**). On Debian/Ubuntu systems like Bandit, `-bash` reads `/etc/profile` and `~/.profile`, and `~/.profile` explicitly sources `~/.bashrc`. Near the bottom of `bandit18`'s `~/.bashrc`, a trap prints `Byebye!` and executes `exit`, slamming the door before you ever see a prompt.

So why does passing `'cat readme'` work? When you supply a remote command to `ssh`, `sshd` skips PTY allocation and invokes `bash -c 'cat readme'`—a **non-interactive** shell. Even on Debian builds where Bash checks `~/.bashrc` under SSH (`SSH_SOURCE_BASHRC`), the very first lines of Ubuntu/Debian's default `~/.bashrc` run an interactive guard:

```bash
case $- in
    *i*) ;;
      *) return;;
esac
```

Because `$-` does not contain `i` in `bash -c 'cat readme'`, `~/.bashrc` hits `return` immediately and exits the file *before* reaching the `Byebye!` trap at the bottom.

```text
ssh user@host                  --> PTY + interactive login shell --> .profile --> .bashrc (past guard) --> Byebye! (kicked)
ssh user@host 'cat readme'     --> no PTY, bash -c 'cat readme' --> .bashrc hits `return` (not *i*) --> prints readme!
scp / sftp                     --> subsystem / non-interactive  --> never enters interactive shell   --> transfers file!
```

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/ssh.1.html" target="_blank" rel="noopener">`ssh` manual</a>
* <a href="https://man7.org/linux/man-pages/man1/scp.1.html" target="_blank" rel="noopener">`scp` manual</a>
* <a href="https://man7.org/linux/man-pages/man1/sftp.1.html" target="_blank" rel="noopener">`sftp` manual</a>

## Solution

1. **Observe the trap (optional)**

   ```bash
   ssh bandit18@bandit.labs.overthewire.org -p 2220
   ```

   *Why?* Confirms you have the right `bandit18` password—auth succeeds, then `~/.bashrc` prints `Byebye!` and closes the connection.

   ![Byebye placeholder](/assets/images/bandit/level-18-to-19/bye.jpg)

2. **(Option A) Run a remote command with SSH (recommended)**

   ```bash
   ssh -p 2220 bandit18@bandit.labs.overthewire.org 'cat readme'
   ```

   *Why?* Forces `sshd` to run `cat readme` non-interactively via `bash -c`, hitting the `*i*` early return in `.bashrc` and streaming `readme` straight back to your local `stdout`.
   If you prefer absolute paths:

   ```bash
   ssh -p 2220 bandit18@bandit.labs.overthewire.org 'cat /home/bandit18/readme'
   ```

   ![ssh-cat placeholder](/assets/images/bandit/level-18-to-19/a.jpg)

   *Bonus — want a full interactive shell anyway?* Pass `-t` to allocate a PTY and launch a clean shell that ignores rc files:

   ```bash
   ssh -t -p 2220 bandit18@bandit.labs.overthewire.org 'bash --norc'
   ```

   The outer `bash -c` skips the trap (non-interactive), and the inner `bash --norc` skips reading `~/.bashrc` altogether, dropping you right into `bandit18`'s home directory.

3. **(Option B) Copy the file out with `scp`**

   *To stdout:*

   ```bash
   scp -P 2220 bandit18@bandit.labs.overthewire.org:readme -
   ```

   *To a local file:*

   ```bash
   scp -P 2220 bandit18@bandit.labs.overthewire.org:readme ./bandit19.pass
   cat ./bandit19.pass
   ```

   Note the uppercase `-P` for port in `scp`/`sftp` (whereas `ssh` uses lowercase `-p`—a classic flag mismatch!).

   ![scp placeholder](/assets/images/bandit/level-18-to-19/b.jpg)

4. **(Option C) Use `sftp`**

   ```bash
   sftp -P 2220 bandit18@bandit.labs.overthewire.org
   sftp> get readme -
   sftp> bye
   ```

   `sftp` talks to `sshd`'s SFTP subsystem rather than an interactive bash prompt, letting you list files (`ls`) and stream `readme` safely.

   ![sftp placeholder](/assets/images/bandit/level-18-to-19/c.jpg)

5. **Copy the password** printed from the file (no trailing spaces/newlines).

6. **Log into the next level (bandit19)**

   ```bash
   ssh bandit19@bandit.labs.overthewire.org -p 2220
   # paste the password you just extracted
   ```

## Password

> This is the password from my run; if yours differs, use the one your terminal printed.

```
cGWpMaKXVwDUNgPAVJbWYuGHVn9zl3j8
```

## Troubleshooting

* **Still seeing `Byebye!`?** → Ensure you passed the remote command as an argument after the host (quotes keep spaces/args intact on the remote side):
  `ssh -p 2220 bandit18@bandit.labs.overthewire.org 'cat readme'`
  Also verify you didn't accidentally pass `-t` without a command—allocating a PTY without a command still launches an interactive login shell and triggers the trap.
* **Permission denied (publickey)?** → If you still have `-i ./bandit17.key` or an agent loaded from Level 16, SSH might fail key auth before asking for a password. Use the password from 17 → 18 (or add `-o PubkeyAuthentication=no`).
* **`scp` complains about `-p` or behaves like SFTP?** → `ssh` takes `-p 2220`; `scp` and `sftp` take uppercase `-P 2220`. On modern OpenSSH (9.0+), `scp` uses the SFTP protocol under the hood by default rather than the legacy `scp -t/-f` remote shell command—either way, it avoids launching an interactive shell prompt, and adding `-O` forces the legacy protocol if you ever test an older server.
* **Weird characters/newlines** → Re-run and copy only the line printed by `cat readme`.
* **Command not found** → Use an explicit binary path: `'/bin/cat /home/bandit18/readme'`.

---

## Copy-paste quick run (one shot)

```bash
# Print the password without opening an interactive shell
ssh -p 2220 bandit18@bandit.labs.overthewire.org 'cat /home/bandit18/readme'

# Then log into the next level:
# ssh bandit19@bandit.labs.overthewire.org -p 2220
# (paste the printed line as the password)
```

## Hardening Note: `.bashrc` Is Not Access Control

Putting `exit` or a restricted menu inside `.bashrc` or `.profile` is a classic broken defense. Users can bypass startup scripts on the client side simply by passing a command (`ssh host 'id'`), spawning `bash --norc`, or using `scp`/`sftp`. If an account should never get shell access or should only run one specific command (like `git` or backups), enforce it server-side in OpenSSH: use `/usr/sbin/nologin` in `/etc/passwd`, configure `ForceCommand internal-sftp` with `ChrootDirectory` in `/etc/ssh/sshd_config`, or restrict individual keys with `command="...",no-pty,no-port-forwarding` inside `authorized_keys`.

---

**Congrats 🎉** You bypassed the interactive shell trap and extracted the next password — welcome to **bandit19**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
