---
title: "OverTheWire Bandit — Level 2 → 3"
description: "A step by step tutorial for OverTheWire Bandit Level 2 → 3."
pubDate: "2023-03-15"
slug: "overTheWire-Bandit-Level-2-to-3"
category: "Linux"
series: "bandit"
seriesOrder: 3
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit3.html"
comments: true
readingTime: 3
---

## Login

Log in as **bandit2** using the password from Level 1 → 2:

```bash
ssh bandit2@bandit.labs.overthewire.org -p 2220
# password: 263JGJPfgU6LtdEvgfWU1XP5yac29mFx
```

> Why? Each Bandit level is a separate UNIX user. To read files inside `/home/bandit2`, you must be logged in as `bandit2`.

## Task

![Task](/assets/images/bandit/level-2-to-3/task.jpg)

The password for the next level is stored in a file named **--spaces in this filename--** located in the **home directory** of `bandit2`.

## A little bit of Theory

This level stacks two shell/CLI behaviors at once: **whitespace word splitting** and **double-dash option parsing**.

Before the kernel ever executes `cat` via `execve()`, Bash tokenizes your input line and runs **word splitting** using the `$IFS` variable (by default: space, tab, newline). If you run `cat --spaces in this filename--` unquoted, Bash chops that single filename into four separate `argv` entries:

```text
Unquoted: cat --spaces in this filename--
  argv = ["cat", "--spaces", "in", "this", "filename--"]
                   └─ treated as a GNU --long-option! (fails)

Quoted + guarded: cat -- "--spaces in this filename--"
  argv = ["cat", "--", "--spaces in this filename--"]
                   │     └─ single literal filename argument
                   └─ stops option parsing
```

Three clean ways keep the entire filename intact *and* stop `cat` from treating `--spaces...` as a flag:

* **Path prefix + quotes:** `cat "./--spaces in this filename--"` (quoting stops `$IFS` splitting; `./` hides the leading `--`).
* **Option terminator + quotes:** `cat -- "--spaces in this filename--"` (`--` ends flag parsing).
* **Backslash escaping + path prefix:** `cat ./--spaces\ in\ this\ filename--` (each `\` escapes the space right after it).

Note the subtle difference between quote types in Bash: **single quotes (`'...'`)** preserve every character literally, whereas **double quotes (`"..."`)** still expand `$VARS` and command substitutions `` `...` `` / `$(...)` while blocking word splitting and globbing. Also, pressing **Tab** after `cat ./--spa` lets Bash auto-complete and escape spaces for you.

**Further reading:**

* <a href="https://www.google.com/search?q=spaces+in+filename" target="_blank" rel="noopener">Searching about “spaces in filename” </a>

## Walkthrough & Solution

1. **Confirm your location**

   ```bash
   pwd
   ```

   *Why?* Verifies you're in `/home/bandit2`, where the target file sits.

2. **List files to inspect the exact name**

   ```bash
   ls -la
   ```

   *Why?* Confirms `--spaces in this filename--` exists and lets you verify there are no extra trailing spaces or weird whitespace characters.

3. **Read the file safely**

   ```bash
   cat "./--spaces in this filename--"
   # or
   cat -- "--spaces in this filename--"
   # or
   cat ./--spaces\ in\ this\ filename--
   ```

   *Why?* Quotes or backslashes preserve spaces inside one `argv` slot, while `./` or `--` prevents `cat` from choking on the leading `--`.

![cat](/assets/images/bandit/level-2-to-3/succes.jpg)

4. **Copy the password** (avoid picking up trailing spaces or newlines).

5. **Log into the next level (`bandit3`)**

   ```bash
   exit
   ssh bandit3@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

### Alternative trick & troubleshooting

* **Spotting invisible whitespace:** If a filename ever fails even when typed carefully, run `ls -b` (or `ls --quoting-style=shell-escape`) to print escaped spaces, tabs (`\t`), or trailing spaces explicitly. Shell input redirection `cat < "--spaces in this filename--"` also bypasses `cat`'s flag parser completely.
* **`cat: unrecognized option '--spaces'`:** You quoted the spaces, but forgot `./` or `--`.
* **`No such file or directory`:** Double-check both the leading and trailing `--`, or lean on **Tab** completion so the shell writes the escapes for you.

## Password

> This is the password shown in my run; if yours differs, copy the one from your own terminal output.

```text
MNk8KNH3Usiio41PRUEoDFPqfxLPlSmx
```

### Defender's view

Unquoted shell expansions (`cp $FILE /backup/` or `for f in $(ls); do ...`) break the moment a file contains a space — and worse, when combined with globs or attacker-controlled names, word splitting turns into arbitrary argument injection. In production Bash scripts, always double-quote variable expansions (`"$file"`), loop directly over globs (`for f in ./*; do`), and pass filenames between tools using NUL-delimited streams (`find ... -print0 | xargs -0`).

---

**Congrats 🎉** You handled filenames with spaces and can now play as **bandit3**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
