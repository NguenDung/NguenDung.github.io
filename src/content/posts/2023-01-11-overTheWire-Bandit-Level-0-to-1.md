---
title: "OverTheWire Bandit — Level 0 → 1"
description: "A step by step tutorial for OverTheWire Bandit Level 0 → 1."
pubDate: "2023-03-08"
slug: "overTheWire-Bandit-Level-0-to-1"
category: "Linux"
series: "bandit"
seriesOrder: 1
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "ssh", "permissions"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit1.html"
comments: true
readingTime: 3
---

## Login

If you’re not already logged in from **Level 0**, connect as **bandit0**:

```bash
ssh bandit0@bandit.labs.overthewire.org -p 2220
# password: bandit0
```

> Why? Each level in Bandit maps to a separate Linux user account. You need `bandit0`'s permissions to read the file holding `bandit1`'s password.

## Task

![Task](/assets/images/bandit/level-0-to-1/task.jpg)

The password for the next level is stored in a file named **readme** located in the **home directory** of `bandit0`.
Use that password to SSH into **bandit1**.

## A little bit of Theory

When `sshd` drops you into a shell, it reads your home directory path from `/etc/passwd` and sets your working directory there (`~`, usually `/home/bandit0`). Three basic concepts govern how you inspect files from that starting point:

* **Listing with metadata (`ls -la`):** Plain `ls` hides entries starting with `.` and omits ownership/permission bits. Adding `-l` (long format) and `-a` (all entries) reveals who owns each file and which users are allowed to read it under Linux **Discretionary Access Control (DAC)**.
* **How permissions work on that `readme`:** You will typically see `-rw-r-----` (or `-r--r-----`) owned by `bandit1` with group `bandit0`. Because `bandit0` is in the owning group, the middle permission triplet (`r--`) grants read access, while `bandit0` cannot modify or overwrite the challenge file.
* **What `cat` actually does:** `cat` (short for *concatenate*) calls `openat()` on the file path you pass, reads chunks in a loop, and writes them to file descriptor `1` (standard output / your terminal).
* **Relative vs. absolute paths:** `readme` and `./readme` resolve relative to your current directory (`pwd`), whereas `/home/bandit0/readme` resolves from the filesystem root `/` regardless of where you `cd`.

## Solution

1. **Confirm you are in the home directory**

   ```bash
   pwd
   ```

   *Why?* Prints `/home/bandit0`, confirming your shell's working directory matches where `readme` lives.

2. **List all files to inspect `readme`**

   ```bash
   ls -la
   ```

   *Why?* Verifies `readme` is a regular file (`-` in the first mode character, not `d` for directory) and confirms `bandit0` has read permission before opening it.

3. **Print the password from `readme`**

   ```bash
   cat readme
   ```

   *Why?* Streams `readme` straight to stdout, printing the password for **bandit1**.

![readme output](/assets/images/bandit/level-0-to-1/pass.jpg)

4. **Copy the password cleanly** — highlight only the token itself so you don't accidentally include a trailing space or newline when pasting.

5. **Exit and log into the next level (`bandit1`)**

   ```bash
   exit
   ssh bandit1@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

   *Why?* Closing `bandit0`'s session and opening a new SSH connection switches your UID to `bandit1`, unlocking Level 1's directory and files.

### Alternative checks & common gotchas

* **Safer than `cat` on unknown files:** On later levels or real engagements, blindly running `cat` on a file without checking it first can dump megabytes of text or binary control bytes that scramble your terminal display (run `reset` if that happens). Using `head -n 20 readme` or `file readme` first is a good habit.
* **Pure Bash without spawning `cat`:** `echo "$(<readme)"` or `while IFS= read -r line; do echo "$line"; done < readme` reads the file using shell builtins alone.
* **Permission denied on login:** Re-copy the password without trailing whitespace; terminals sometimes append a newline or space on double-click selection.
* **No such file or directory:** Run `pwd` and `ls -la` — if you `cd`'d elsewhere, `cd ~` returns you home immediately.

## Real-world takeaway

Plaintext credentials sitting in readable home-directory files (`README`, `.env`, `.bash_history`, `notes.txt`) are one of the fastest paths to lateral movement after an initial foothold. Always restrict sensitive files with `chmod 600` (owner-only read/write), set a conservative `umask` (`077` for sensitive service accounts), and keep secrets out of static files in `$HOME` altogether.

## Password

> This is the password shown in my run; if it doesn’t match yours, copy the one from your own terminal output.

```text
ZjLjTmM6FvvyRnrb2rfNWOZOTa6ip5If
```

---

**Congrats 🎉** You’ve retrieved the password from `readme` and can now play as **bandit1**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/automation/sui.gif)
