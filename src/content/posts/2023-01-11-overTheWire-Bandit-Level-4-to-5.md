---
title: "OverTheWire Bandit — Level 4 → 5"
description: "A step by step tutorial for OverTheWire Bandit Level 4 → 5."
pubDate: "2023-03-22"
slug: "overTheWire-Bandit-Level-4-to-5"
category: "Linux"
series: "bandit"
seriesOrder: 5
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit5.html"
comments: true
readingTime: 4
---

## Login

Log in as **bandit4** using the password you just obtained from Level 3 → 4.

```bash
ssh bandit4@bandit.labs.overthewire.org -p 2220
# password: 2WmrDFRmJIq3IPxneAaMGhap0pFhF3NJ
```

> Why? Each Bandit level is a different UNIX user; to solve 4 → 5 you must be `bandit4`.

## Task

![Task](/assets/images/bandit/level-4-to-5/task.jpg)

The password for the next level is stored in the **only human-readable file** inside the directory **`inhere`** in `bandit4`'s home.

## A little bit of Theory

Inside `inhere`, the files are named **`-file00`** through **`-file09`**. That leading `-` is a classic UNIX footgun because of how shells and C programs split responsibility:

1. **Shell globbing happens before `execve()`**: When you type `cat *`, Bash expands `*` alphabetically into `argv` *before* launching `cat`.
2. **`getopt()` parses leading dashes as flags**: Standard GNU/POSIX utilities walk `argv[1..]` with `getopt()` or `getopt_long()`. Any token starting with `-` (that isn't `-` alone or `--`) gets treated as bundled short options (`-f -i -l -e ...`) instead of a path.

```text
cat *       ──► argv = ["cat", "-file00", "-file01", ...]  ──► getopt() sees flags ──► invalid option!
cat ./*     ──► argv = ["cat", "./-file00", ...]           ──► starts with '.', not '-' ──► opens file
cat -- *    ──► argv = ["cat", "--", "-file00", ...]       ──► '--' ends option parsing   ──► opens file
```

Once path resolution is safe, you still need to tell binary noise apart from readable text without corrupting your terminal. Linux does not care about file extensions here—**`file`** opens each candidate, inspects magic headers and byte distributions via `libmagic`, and classifies whether the payload contains control bytes (`data`) or printable 7-bit characters (`ASCII text`). Filtering strictly for `: ASCII text` avoids false positives from `"Non-ISO extended-ASCII"` or `"UTF-8 Unicode text"` filled with random high bytes.

If you accidentally `cat` a binary blob, raw bytes matching ANSI/VT100 escape sequences (like `0x1b` or `0x0e` Shift-Out) can switch your terminal emulator into line-drawing glyphs. Typing `reset` (blindly if needed) sends the terminal initialization sequence and restores normal rendering.

**Further reading (open in new tab):**

* <a href="https://man7.org/linux/man-pages/man1/file.1.html" target="_blank" rel="noopener">`file` command manual</a>
* <a href="https://man7.org/linux/man-pages/man1/grep.1.html" target="_blank" rel="noopener">`grep` manual</a>

## Solution (step-by-step, with reasons)

1. **Move into the directory with the files**

   ```bash
   cd inhere
   ```

   *Why?* Working inside `inhere` keeps globs short and lets you inspect the ten candidate files cleanly.

2. **Identify the only human-readable file**

   ```bash
   file ./* | grep ': ASCII text'
   ```

   *Why?* `./*` expands every entry to `./-file00` … `./-file09` so `file` treats them strictly as paths. `libmagic` inspects each file's bytes, and `grep` isolates the single genuine `ASCII text` match.

![file + grep output](/assets/images/bandit/level-4-to-5/acii.jpg)

3. **Print the password**
   Suppose the previous command showed `./-file07: ASCII text`. Read it with:

   ```bash
   cat ./-file07
   # or: cat -- -file07
   ```

   *Why?* Prefixing with `./` makes the first character `.` instead of `-`; passing `--` signals `getopt()` to stop parsing options and treat all remaining arguments as literal filenames.

![cat target file](/assets/images/bandit/level-4-to-5/succes.jpg)

4. **Copy the password** (no extra spaces/newlines).

5. **Log into the next level (bandit5)**

   ```bash
   exit
   ssh bandit5@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

### Alternative: skipping `cd` or scanning with `strings`

Notice that `-file00` only starts with `-` when referenced from *inside* `inhere`. From `bandit4`'s home directory, `inhere/-file00` starts with `i`, so you can run `file inhere/*` directly without `./` or `--`. Another quick trick on unknown blobs is `strings -n 16 inhere/*`, which prints runs of 16+ printable ASCII characters without risking terminal garbage.

## Hardening note: argument injection

Leading-dash filenames aren't just an annoyance—they are a real privilege-escalation vector called **wildcard injection** (or argument injection). If a root cronjob runs `tar -czf /backup/out.tgz *` or `chown www-data:www-data *` inside a user-writable directory, an attacker can drop empty files named `--checkpoint=1` and `--checkpoint-action=exec=sh payload.sh`, turning data filenames into command flags.

Defensively, always end option parsing with `--`, anchor globs with `./*` (never bare `*`), and quote variable expansions (`"$file"`) in shell scripts.

## Password

> This is the password shown in my run; if yours differs, copy the one from your own terminal output.

```
4oQYVPkxZOOEOO5pTW81FB8j8lxXGUQw
```

**Troubleshooting**

* `cat: invalid option` → Use `cat ./-filename` or `cat -- -filename`.
* `No such file or directory` → Ensure you `cd inhere` and copy the filename **exactly**.
* Terminal looks weird after `cat` → You probably viewed a binary; run `reset`, then use `file ./* | grep ': ASCII text'`.

---

**Congrats 🎉** You found the only human-readable file and can now play as **bandit5**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/leviathan/sui.gif)
