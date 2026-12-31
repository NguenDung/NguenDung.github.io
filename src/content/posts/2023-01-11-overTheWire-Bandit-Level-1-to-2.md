---
title: "OverTheWire Bandit — Level 1 → 2"
description: "A step by step tutorial for OverTheWire Bandit Level 1 → 2."
pubDate: "2023-03-12"
slug: "overTheWire-Bandit-Level-1-to-2"
category: "Linux"
series: "bandit"
seriesOrder: 2
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit2.html"
comments: true
readingTime: 3
---

## Login

Log in as **bandit1** using the password from the previous level:

```bash
ssh bandit1@bandit.labs.overthewire.org -p 2220
# password: ZjLjTmM6FvvyRnrb2rfNWOZOTa6ip5If
```

> Why? Each Bandit level is a separate UNIX user. To read files inside `/home/bandit1`, you must hold `bandit1`'s UID.

## Task

![Task](/assets/images/bandit/level-1-to-2/task.jpg)

The password for the next level is stored in a file named **-** (a single hyphen) located in the **home directory** of `bandit1`.

## A little bit of Theory

At the Linux kernel / VFS layer, `-` is a completely legal filename — the only two bytes forbidden in a Linux filename are `/` (path separator) and `\0` (NUL string terminator).

The trap here lives in **userspace argument parsing**, not the filesystem. Almost every GNU/POSIX command-line tool parses `argv` via `getopt()` before opening any file:

```
Command              How cat interprets argv[1]              Result
------------------   -------------------------------------   -------------------------
cat -                Special token: read fd 0 (stdin)        Hangs waiting for input
cat -- -             "--" ends option parsing; "-" is file   Opens "-" on disk
cat ./-              Starts with '.', not '-'                Opens "./-" on disk
cat < -              Shell opens "-" as fd 0 before exec()   Reads "-" via stdin
```

* **`cat -` hangs:** By POSIX convention, a bare `-` tells utilities to read **standard input (stdin)** instead of an on-disk path. `cat -` sits there echoing whatever you type until you send EOF (`Ctrl+D`).
* **Prefixing a path (`./-` or `/home/bandit1/-`):** Because the argument starts with `.` or `/`, `getopt()` skips option/stdin handling and passes the string straight to `openat()`.
* **Option terminator (`--`):** Everything after `--` is forced into positional filename operands, so `cat -- -` treats `-` as a literal filename rather than a flag or stdin marker (note: `--` works for most GNU coreutils like `cat`, `rm`, and `grep`, though a handful of tools still treat a lone `-` after `--` as stdin — `./-` is universally safe).

**Further reading:**

* <a href="https://www.google.com/search?q=dashed+filename" target="_blank" rel="noopener">Why a dash `-` is tricky as a filename </a>
* <a href="https://linux.die.net/abs-guide/special-chars.html" target="_blank" rel="noopener">Bash special characters (ABS Guide) </a>

## Solution

1. **Verify where you are**

   ```bash
   pwd
   ```

   *Why?* Confirms you landed in `/home/bandit1`.

2. **List files to see the target**

   ```bash
   ls -la
   ```

   *Why?* Confirms `-` sits in the current directory and shows its size and permissions.

3. **Read the file named `-` safely**

   ```bash
   cat ./-
   ```

   *Why?* `./-` resolves to the exact same inode as `-`, without starting with a hyphen.

   *Other valid ways to bypass `cat`'s parser:*

   ```bash
   cat -- -
   cat /home/bandit1/-
   cat < -
   ```

   Notice that `cat < -` works for a totally different reason: **Bash** resolves `-` via `open()` during shell redirection and attaches it to file descriptor `0`, so `cat` never sees `-` in `argv` at all.

![cat](/assets/images/bandit/level-1-to-2/succes.jpg)

4. **Copy the password** (double-check there are no trailing spaces or newlines).

5. **Log into the next level (`bandit2`)**

   ```bash
   exit
   ssh bandit2@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

### Quick pitfalls

* **Terminal looks frozen after `cat -`:** You accidentally started reading from stdin. Press `Ctrl+D` (EOF) or `Ctrl+C` to break out.
* **`cat: invalid option -- '...'`:** Happens on files starting with `-` when you forget `./` or `--`.
* **`No such file or directory`:** Confirm `pwd` is `/home/bandit1` or use the full path `/home/bandit1/-`.

## Password

> This is the password shown in my run; if yours differs, copy the one from your own terminal output.

```text
263JGJPfgU6LtdEvgfWU1XP5yac29mFx
```

## Why this matters in production

Dash-prefixed filenames aren't just a quirky puzzle — they cause **argument injection** vulnerabilities. If a cron job or backup script runs an unguarded wildcard like `tar cf /backup/out.tar *` or `rm *` inside an untrusted directory, an attacker who drops files named `--checkpoint=1` and `--checkpoint-action=exec=sh payload.sh` can turn a wildcard expansion into arbitrary command execution. Always anchor globs with `./*` or insert `--` before expanded filenames (e.g., `rm -- "$file"`).

---

**Congrats 🎉** You’ve extracted the password from the tricky `-` file and can now play as **bandit2**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
