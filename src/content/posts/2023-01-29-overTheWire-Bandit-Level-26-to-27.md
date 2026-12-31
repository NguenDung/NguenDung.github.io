---
title: "OverTheWire Bandit — Level 26 → 27"
description: "A step by step tutorial for OverTheWire Bandit Level 26 → 27."
pubDate: "2023-06-09"
slug: "overTheWire-Bandit-Level-26-to-27"
category: "Linux"
series: "bandit"
seriesOrder: 27
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "suid", "networking", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit27.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit26** (use the key from Level 25 → 26, or the password if you have it).

```bash
ssh -i bandit26.sshkey -p 2220 bandit26@localhost
# or
ssh bandit26@bandit.labs.overthewire.org -p 2220
# password: s0773xxkk0MXfdqOfPRVr9L3jJBUOgCZ
```

> Why? Each Bandit level is a separate UNIX user. To solve 26 → 27, you must be the `bandit26` user first—and yes, `bandit26` still drops you into `/usr/bin/showtext`, so you’ll reuse the `more → vim → bash` escape from the previous level.

## Task

![Task placeholder](/assets/images/bandit/level-26-to-27/task.jpg)

“Good job getting a shell! Now hurry and grab the password for **bandit27**.”
You’ll find a helper binary in `bandit26`’s home directory that can **run commands as `bandit27`**.

## Under the Hood: SUID Binaries & Kernel Credentials

Back in Level 19 → 20 we briefly met `bandit20-do`. Here we see the exact same pattern (`bandit27-do`), and it’s worth understanding what the Linux kernel is actually doing when you run it.

Every Linux process carries several user IDs inside its kernel `cred` structure:

* **Real UID (`ruid`):** Who *started* the process (`bandit26`, UID `11026`).
* **Effective UID (`euid`):** Whose *permissions* the kernel checks when opening files like `/etc/bandit_pass/bandit27`.
* **Saved Set-User-ID (`suid`):** Lets a privileged binary temporarily drop and re-acquire its elevated `euid`.

When a compiled ELF binary has the **SUID bit** set (`-rwsr-x---`, octal `4750`), `execve()` elevates `euid` (and `suid`) to match the file’s owner (`bandit27`) instead of keeping `ruid`:

```text
[bash] (ruid=bandit26, euid=bandit26)
   │
   └── execve("./bandit27-do", ["cat", "/etc/bandit_pass/bandit27"])
         │  kernel sees S_ISUID bit on ELF owned by bandit27
         ▼
[bandit27-do] (ruid=bandit26, euid=bandit27)
   │
   └── execvp("cat", ...)   <-- euid=bandit27 is preserved across exec!
         │
         ▼
[cat] opens /etc/bandit_pass/bandit27  ──► kernel checks euid == bandit27 ──► ALLOW!
```

Two important UNIX subtleties explain why this works the way it does:

1. **Why it’s a compiled C binary, not a shell script:** The Linux kernel deliberately ignores the SUID bit on `#!` interpreted scripts (`#!/bin/sh`) because of an ancient TOCTOU race condition between reading the script’s permissions and spawning the interpreter. So wrappers like `bandit27-do` must be compiled ELF executables.
2. **Why `bash` behaves strangely with SUID:** If you try `./bandit27-do bash`, you might be surprised to see `whoami` still say `bandit26`! By design, `/bin/bash` checks at startup whether `euid != ruid`; if they differ and you didn’t pass `-p` (privileged mode), Bash drops `euid` back down to `ruid` as a safety guard against accidental SUID shell spawns. Calling `cat` directly (or passing `bash -p`) avoids that drop.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/more.1.html" target="_blank" rel="noopener">`more(1)` manual</a> · <a href="https://man7.org/linux/man-pages/man2/execve.2.html" target="_blank" rel="noopener">`execve(2)` & SUID behavior</a>
* <a href="https://vimhelp.org/" target="_blank" rel="noopener">Vim help</a>

## Walkthrough

1. **Ensure you really have an interactive shell as `bandit26`**

   If you get kicked out right away (because of `/usr/bin/showtext`), **shrink your terminal** down to ~5–10 lines so `more` shows `--More--`, press **`v`** to open Vim, then run:

   ```
   :set shell=/bin/bash
   :shell
   ```

   *Why?* Even when logging in directly with the `bandit26` password, `/etc/passwd` still forces `/usr/bin/showtext` as your login shell. You need a real `bash` process before you can inspect files and invoke `./bandit27-do`.

2. **List the home directory and discover the helper**

   ```bash
   ls -la
   ```

   You should see **`bandit27-do`** and `text.txt`.

   *Why?* Look closely at the permissions column on `bandit27-do`: `-rwsr-x--- bandit27 bandit26`. That lowercase `s` in the owner’s execute slot is the SUID bit, and group `bandit26` has execute (`x`) permission, meaning only `bandit26` (not random other users) can run it.

3. **Check what the helper does**

   ```bash
   ./bandit27-do
   # or: strings ./bandit27-do
   ```

   You’ll see usage like:

   ```
   Run a command as another user.
     Example: ./bandit27-do id
   ```

   *Why?* Running it with no arguments prints its built-in usage banner, confirming it executes whatever command and arguments you pass with `bandit27`’s privileges.

4. **Verify effective user**

   ```bash
   ./bandit27-do id
   ```

   *Why?* Sanity-check that commands run with `euid=11027(bandit27)`. Notice `uid=` stays `11026(bandit26)` while `euid=` becomes `11027(bandit27)`—classic SUID output.

5. **Read the password for `bandit27` using the helper**

   ```bash
   ./bandit27-do cat /etc/bandit_pass/bandit27
   ```

   *Why?* `cat` inherits `euid=bandit27`, so the kernel allows it to open `/etc/bandit_pass/bandit27` and print the next level’s password straight to your terminal.

   ![password read placeholder](/assets/images/bandit/level-26-to-27/read.jpg)

### Alternative Ways to Use `bandit27-do`

If you want to poke around `bandit27`’s files interactively instead of prefixing every command with `./bandit27-do`, pass `-p` to Bash so it keeps the elevated `euid`:

```bash
./bandit27-do /bin/bash -p
id
cat /etc/bandit_pass/bandit27
```

You can also run `./bandit27-do /bin/sh` on systems where `/bin/sh` is `dash`, since `dash` does not automatically reset `euid != ruid` like Bash does.

## Password

> Paste here the exact line printed by the helper (of course from your own run).

```
upsNCc7vzaRDx6oZC6GiR6ERwe1MowGB
```

**Troubleshooting**

* **Still stuck in `showtext`?** → Make the terminal short before SSHing, press **`v`** at `--More--` to open Vim, then `:set shell=/bin/bash` and `:shell`.
* **`Permission denied` executing `./bandit27-do`** → Ensure you’re in **`/home/bandit26`** (the current working directory after `:shell` is usually `/home/bandit26`, unless you `cd`’d elsewhere). If needed, run it with the absolute path:
  `/home/bandit26/bandit27-do cat /etc/bandit_pass/bandit27`
* **Ran `./bandit27-do bash` and still got `Permission denied` on `/etc/bandit_pass/bandit27`?** → That’s Bash’s privilege-drop feature kicking in when `euid != ruid`. Pass `-p` (`./bandit27-do bash -p`) or invoke `cat` directly.
* **Got the wrong password?** → Double-check you ran the helper on `/etc/bandit_pass/bandit27` (not `bandit26`).

---

## Defender's view: SUID Wrappers Done Wrong

A generic SUID binary that calls `execvp(argv[1], &argv[1])` is functionally identical to giving the caller `sudo -u target ALL` with `NOPASSWD`. Even if a developer tries to hardcode a "safe" command without an absolute path (like `system("cat ...")`), an attacker can still hijack `PATH` or abuse environment variables (`LD_PRELOAD` is stripped by the dynamic linker on SUID binaries, though `PATH` is not!).

In real production environments:

* **Avoid generic SUID executors:** Use narrowly scoped `sudoers` rules pointing to absolute paths with fixed arguments, or better yet, split privileges via a small daemon over a UNIX domain socket.
* **Prefer Linux Capabilities over full SUID:** If a binary only needs to bind a low port (`CAP_NET_BIND_SERVICE`) or read restricted files (`CAP_DAC_READ_SEARCH`), assign just that capability with `setcap` rather than granting full UID power.
* **Mount with `nosuid`:** User-writable partitions (`/tmp`, `/home`, `/var/tmp`) should be mounted `nosuid,nodev` so stray SUID binaries can never escalate privileges.

---

**Congrats 🎉** You leveraged the `bandit27-do` helper to execute as **bandit27** and retrieved the next credentials!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
