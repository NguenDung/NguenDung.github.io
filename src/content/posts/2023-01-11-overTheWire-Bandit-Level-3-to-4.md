---
title: "OverTheWire Bandit — Level 3 → 4"
description: "A step by step tutorial for OverTheWire Bandit Level 3 → 4."
pubDate: "2023-03-19"
slug: "overTheWire-Bandit-Level-3-to-4"
category: "Linux"
series: "bandit"
seriesOrder: 4
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit4.html"
comments: true
readingTime: 3
---

## Login

Log in as **bandit3** using the password from Level 2 → 3:

```bash
ssh bandit3@bandit.labs.overthewire.org -p 2220
# password: MNk8KNH3Usiio41PRUEoDFPqfxLPlSmx
```

> Why? Each Bandit level is a separate UNIX user. To step inside `/home/bandit3`, you must hold `bandit3`'s account session.

## Task

![Task](/assets/images/bandit/level-3-to-4/task.jpg)

The password for the next level is stored in a **hidden file** named **`...Hiding-From-You`** inside the directory **`inhere`** in `bandit3`’s home.

## A little bit of Theory

On Linux, "hidden" files are a **userspace convention**, not a kernel or filesystem security flag. Unlike Windows (which tracks an explicit `FILE_ATTRIBUTE_HIDDEN` metadata bit), the Linux VFS and `getdents64()` directory-reading syscall return every entry in a directory regardless of name.

Tools simply agree to skip filenames beginning with a dot `.`:

* **`ls` vs. `ls -a` / `ls -A`:** Plain `ls` hides dotfiles. `ls -a` prints everything — including the two special directory links `.` (current directory) and `..` (parent directory). `ls -A` (`--almost-all`) shows dotfiles while omitting `.` and `..` for cleaner output.
* **Three dots (`...Hiding-From-You`):** Since the name starts with `.` and is neither `.` nor `..`, tools treat it as a normal hidden file. Notice it has no spaces, and the hyphens aren't leading characters, so `cat` won't parse them as options.
* **Shell wildcards ignore dotfiles too:** By default, Bash globbing like `cat *` skips leading-dot filenames unless `shopt -s dotglob` is enabled — a common surprise when inspecting a directory quickly.

**Further reading:**

* <a href="https://www.google.com/search?q=linux+hidden+files" target="_blank" rel="noopener">Search: linux hidden files</a>
* <a href="https://man7.org/linux/man-pages/man1/ls.1.html" target="_blank" rel="noopener">`ls` manual (man7.org)</a>

## Solution

1. **Enter the `inhere` directory**

   ```bash
   cd inhere
   ```

   *Why?* Moves your working directory into `/home/bandit3/inhere`.

2. **List everything, including dotfiles**

   ```bash
   ls -la
   ```

   *Why?* Without `-a` (or `-A`), `inhere` looks completely empty. With `-la`, `...Hiding-From-You` shows up along with its owner and permission bits.

3. **Read the hidden file**

   ```bash
   cat "...Hiding-From-You"
   # or
   cat ./...Hiding-From-You
   ```

   *Why?* Prints the file contents to stdout. Quoting or prefixing `./` keeps typos and accidental shell expansions at bay, and Tab completion works as soon as you type `cat .` and hit **Tab** twice.

![cat](/assets/images/bandit/level-3-to-4/succes.jpg)

4. **Copy the password** (no extra spaces or newlines).

5. **Log into the next level (`bandit4`)**

   ```bash
   exit
   ssh bandit4@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

### Alternative one-liner & pitfalls

* **Without changing directories:** You don't even have to `cd` — both `ls -lA inhere` and `find inhere` show dotfiles by default (`find` does not hide dot-prefixed entries), and `cat inhere/...Hiding-From-You` reads it in one shot.
* **Dot-count typo:** `No such file or directory` usually means you typed two dots (`..Hiding-From-You`) instead of three (`...Hiding-From-You`), or tried `cat *` expecting Bash to match dotfiles.
* **Empty `ls`:** If a folder appears blank during recon, never trust plain `ls` — immediately follow up with `ls -lA` or `find . -maxdepth 2`.

## Password

> This is the password shown in my run; if yours differs, copy the one from your own terminal output.

```text
2WmrDFRmJIq3IPxneAaMGhap0pFhF3NJ
```

> **Hardening note:** Because a leading dot only hides a file from casual directory listings — never from `open()`, web servers, or backup scripts — dotfiles are prime targets in real-world engagements. Exposed `.env`, `.git/`, `.htaccess`, `.npmrc`, or `.ssh/` files routinely leak database passwords and source code when deployed into public web roots or copied blindly into container images. Enforce real access control via filesystem permissions (`chmod 600` / `700`), web-server deny rules, and `.dockerignore`/`.gitignore` hygiene rather than relying on dotfile obscurity.

---

**Congrats 🎉** You found the hidden file and can now play as **bandit4**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
