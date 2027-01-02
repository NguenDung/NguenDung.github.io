---
title: "OverTheWire Bandit — Level 32 → 33"
description: "A step by step tutorial for OverTheWire Bandit Level 32 → 33."
pubDate: "2023-06-30"
slug: "overTheWire-Bandit-Level-32-to-33"
category: "Linux"
series: "bandit"
seriesOrder: 33
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "priv-esc", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit33.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit32** using the password you obtained from Level 31 → 32.

```bash
ssh bandit32@bandit.labs.overthewire.org -p 2220
# password: 3O9RfhqyAlVBEZpVb6LYStshZoqoSx5K
```

> Why? Each Bandit level is a separate UNIX user. To solve 32 → 33, you must be the `bandit32` user.

## Task

![Task placeholder](/assets/images/bandit/level-32-to-33/task.jpg)

When you log in, you’re dropped into an **UPPERCASE SHELL** that **uppercases** whatever you type (so `ls` becomes `LS`, which doesn’t exist).
Goal: **break out to a real shell** and read the password for **`bandit33`**.

## A little bit of Theory

When `sshd` logs you in as `bandit32`, it looks up the login shell in `/etc/passwd`. Instead of `/bin/bash`, `bandit32` is assigned a custom wrapper program (`uppershell`). That wrapper reads a line from `stdin`, converts ASCII lowercase letters (`a-z`) to uppercase (`A-Z`), and passes the transformed string to a real POSIX shell (`/bin/sh`) for execution.

Because Linux paths and command names are **case-sensitive**, `ls` becomes `LS` (`LS: not found`) and `cat /etc/bandit_pass/bandit33` becomes `CAT /ETC/BANDIT_PASS/BANDIT33` (`not found`).

The flaw is **execution order**. The uppercase filter runs *before* the underlying shell performs **POSIX parameter expansion**:

```text
Your input      uppershell filter         /bin/sh execution
──────────      ─────────────────         ─────────────────
  ls       ──▶    toupper("ls")   ──▶  "LS"  ──▶  LS: not found
  $0       ──▶    toupper("$0")   ──▶  "$0"  ──▶  expands $0 -> /bin/sh  ──▶  $
```

Digits and punctuation have no uppercase equivalents, so `$0` passes through the filter byte-for-byte intact. Once `/bin/sh` evaluates that command line, `$0` expands to the shell's own `argv[0]`—the executable path `/bin/sh` (or `sh`)—and spawns an interactive, unfiltered shell!

Why does `uppershell` even have access to `/bin/sh`? Because instead of implementing a tiny built-in parser that forks and calls `execve()` directly, the wrapper takes your uppercased input buffer and hands it to a child POSIX shell (effectively `/bin/sh -c "<UPPERCASED_INPUT>"` via `system()` or `execl()`). That single architectural shortcut leaves every non-alphabetic POSIX shell feature—parameter expansion (`$0`, `${0}`), special variables (`$?`, `$-`, `$$`), command substitution (`$(...)`), arithmetic (`$((...))`), and path globbing (`?`, `*`)—completely intact for anyone who knows the evaluation order.

**Further reading:**

* <a href="https://pubs.opengroup.org/onlinepubs/9699919799/utilities/V3_chap02.html" target="_blank" rel="noopener">Shell command language (POSIX)</a>

## Solution

1. **Spawn a real shell using a variable expansion**

   At the `>>` prompt inside `uppershell`, type dollar-zero and press Enter:

   ```bash
   $0
   ```

   *Why?* `$0` survives `toupper()` untouched and expands inside `/bin/sh` **after** the uppercase filter, dropping you straight into a clean `$` prompt where lowercase commands work normally.

2. **Verify who you are (optional)**

   ```bash
   whoami
   # bandit32
   ```

   *Why?* Sanity-check that you broke out of the `uppershell` input wrapper while keeping the `bandit32` UID needed to read the next password.

3. **Read the next password**

   ```bash
   cat /etc/bandit_pass/bandit33
   ```

   *Why?* Every Bandit level stores the next user's password in `/etc/bandit_pass/<user>`, with permissions allowing only the preceding level (`bandit32`) to read `bandit33`.

   ![password read placeholder](/assets/images/bandit/level-32-to-33/read.jpg)

### Why wildcards and `$SHELL` are traps here

When trying to bypass an alphabetic filter in a shell, three other ideas often come up—and understanding why they fail or mislead you is worth knowing:

* **`$SHELL` loops back into the jail:** `$SHELL` is already uppercase, so it passes the filter too. However, `sshd` sets `$SHELL` from the user's `/etc/passwd` entry—which for `bandit32` points to `uppershell` itself! Typing `$SHELL` simply launches a nested `uppershell` instead of escaping it. `$0` works specifically because `uppershell` hands your command to `/bin/sh` internally, making the child shell's `argv[0]` equal `/bin/sh`.
* **Pathname globbing like `/???/??` is non-deterministic:** A pattern of question marks (`/???/??` for `/bin/sh`) avoids letters, and shells expand wildcards alphabetically. The problem is `/bin` contains many two-letter binaries (`/bin/cp`, `/bin/dd`, `/bin/df`, `/bin/ln`, `/bin/ls`, `/bin/mv`, `/bin/ps`, `/bin/rm`, `/bin/sh`), so `/???/??` resolves to the *first* match (typically `cp`, which prints a missing-operand error) rather than `sh`. `$0` targets the shell binary directly with zero guessing.
* **Uppercase environment variables like `$PATH` or `$HOME` only help with reading/inspection:** You can run `echo`? No—`echo` becomes `ECHO`, which fails—unless you pass a command that does not rely on lowercase names at all. Even `$((...))` arithmetic or `$_` cannot replace an executable name on its own the way `$0` does in one shot.

Once you land at the real `$` prompt from `$0`, you can even verify the wrapper setup yourself by inspecting `grep bandit32 /etc/passwd`—you will see `bandit32`'s login shell set straight to `/usr/bin/uppershell` rather than `/bin/bash`. Running `ps -f` from your escaped shell also shows the exact process tree: `sshd` spawning `uppershell`, which in turn spawned `/bin/sh` with your expanded `$0`.

## Password

> Paste here the exact line your terminal printed:

```
tQdtbs5D5i2vJwkO8mEyYEyTL8izoeJ0
```

---

## Troubleshooting

* **`$0: command not found` or unexpected value** → Run `echo "$0"` inside the wrapper to see what `$0` actually expands to. If it evaluates to `-sh` or a name with a leading dash, try `${0}` or check `"$SHELL"` (if `SHELL` happened to be overridden in your environment).
* **Input still uppercased?** → Verify you typed `$0` (dollar sign followed by the digit zero, no spaces) and check whether you hit Enter inside the original `uppershell` vs a nested one.
* **Permission denied on `/etc/bandit_pass/bandit33`** → Confirm `id` or `whoami` reports `bandit32`.

---

## Defender's view

`uppershell` is a playful puzzle, yet it illustrates a failure pattern that shows up constantly in real production systems: **trying to restrict a shell by filtering characters before handing input to a shell interpreter**.

Whether a wrapper uppercases letters, strips spaces (`IFS`), or blocks command names via regex, passing user-controlled bytes to `system()`, `popen()`, or `/bin/sh -c` means the shell's full parser—parameter expansion (`$0`, `${...}`), arithmetic, globbing, and subshells—still runs after your filter. Attackers routinely chain punctuation-only expansions or environment variables (`$IFS`, `$PATH`, `$HOME`) to reconstruct commands even when every ASCII letter is blocked or mangled.

In real environments, safe command restriction means **never invoking a general-purpose shell**:

1. Use `execve()` directly with a fixed binary path and explicit `argv[]` array (no `sh -c`).
2. For SSH-restricted accounts (like git-only or backup users), use dedicated minimal binaries (`git-shell`, `rssh`, or an explicit SSH `ForceCommand` dispatcher that validates an allowlisted subcommand).
3. Enforce isolation at the kernel layer—namespaces, `seccomp-bpf` syscall filters, `AppArmor`/`SELinux` profiles, or read-only containers—so even a shell escape cannot touch unintended files.

---

**Congrats 🎉** You bypassed the **uppercasing shell** using variable expansion and grabbed the next credentials. On to **bandit33**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/automation/sui.gif)
