---
title: "OverTheWire Bandit — Level 5 → 6"
description: "A step by step tutorial for OverTheWire Bandit Level 5 → 6."
pubDate: "2023-03-25"
slug: "overTheWire-Bandit-Level-5-to-6"
category: "Linux"
series: "bandit"
seriesOrder: 6
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit6.html"
comments: true
readingTime: 4
---

## Login

Log in as **bandit5** using the password you just obtained from Level 4 → 5.

```bash
ssh bandit5@bandit.labs.overthewire.org -p 2220
# password: 4oQYVPkxZOOEOO5pTW81FB8j8lxXGUQw
```

> Why? Each Bandit level is a separate UNIX user. To solve 5 → 6, you must be the `bandit5` user.

## Task

![Task](/assets/images/bandit/level-5-to-6/task.jpg)

The password for the next level is stored **somewhere under** the directory **`inhere`** and the file has **all** of these properties:

* **human-readable**
* **1033 bytes** in size
* **not executable**

## Under the hood: how `find` filters metadata

Opening hundreds of nested files with `file` works, but it is unnecessary I/O. **`find`** walks the directory tree via `getdents64()` and checks **inode metadata** (`lstat()`/`statx()`) first—never reading a single byte of file content:

* **`-type f`**: Regular file only (skips directories, symlinks, sockets).
* **`-size 1033c`**: Exact size in bytes. The **`c`** suffix (historically "characters") is mandatory—without a suffix, POSIX `find` counts 512-byte blocks, so `-size 1033` would look for ~528 KB files!
* **`-readable`** and **`! -executable`**: Checks effective permissions (`faccessat()` against your UID/GID and mode bits) to keep non-executable files you can actually read.

```text
inhere/maybehere00..19/
   └── readdir + stat() ──► type == regular? ──► size == 1033B? ──► R_OK && !X_OK? ──► print path
```

Two subtle wins here: `find` evaluates predicates left-to-right and short-circuits on the first false test, and unlike shell globs (`*`), `find` does **not** skip hidden dotfiles (names starting with `.`).

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/find.1.html" target="_blank" rel="noopener">`find` command manual</a>
* <a href="https://man7.org/linux/man-pages/man1/cat.1.html" target="_blank" rel="noopener">`cat` manual</a>

## Solution

1. **Inspect the `inhere` tree**

   ```bash
   cd inhere && ls -la
   ```

   *Why?* Quick overview of the directory layout before searching—you'll see 20 subdirectories (`maybehere00` through `maybehere19`), each packed with regular files, dotfiles, and space-named decoys.

![Listing inhere](/assets/images/bandit/level-5-to-6/inhere.jpg)

2. **Search for the file matching all constraints**

   ```bash
   find .. -path '*/inhere/*' -type f -size 1033c -readable ! -executable -print
   # or, when already inside inhere:
   find . -type f -size 1033c -readable ! -executable -print
   ```

   *Why?* Combines metadata predicates into one pass. Notice the result lives in a **dotfile** (`.file2`), which plain `ls` or `inhere/*/*` would have missed completely.

   *Example result (from my run):*

   ```
   inhere/maybehere07/.file2
   ```

3. **(Optional) Verify the type**

   ```bash
   file inhere/maybehere07/.file2
   ```

   *Why?* `find` doesn't have a built-in "is ASCII" predicate, so confirming with `file` ensures the 1033-byte hit isn't binary data. You'll see `ASCII text, with very long lines (1000)`—meaning the password sits alongside padding spaces/newlines, still 100% readable.

![find output](/assets/images/bandit/level-5-to-6/file.jpg)

4. **Print the password**

   ```bash
   cat inhere/maybehere07/.file2
   ```

   *Why?* Outputs the content—the password for the next level (trailing whitespace is just padding from the 1033-byte requirement).

![cat target](/assets/images/bandit/level-5-to-6/succes.jpg)

5. **Copy the password** (no extra spaces/newlines).

6. **Log into the next level (bandit6)**

   ```bash
   exit
   ssh bandit6@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

### Quick alternative: verifying type inline with `-exec`

If multiple files ever match the size and permission constraints, skip the manual second step by batching `file` directly inside `find`:

```bash
find . -type f -size 1033c -readable ! -executable -exec file {} +
```

Using `+` instead of `\;` passes all matching paths to a single `file` invocation—even safe when filenames contain spaces, because `find` builds `argv` directly without invoking a shell.

## Why this matters in production

During incident response and Linux post-exploitation triage, metadata-first `find` queries are indispensable. Blue teams hunt recently dropped webshells or persistence implants (`find /var/www -type f -mtime -2 -executable`) without touching file payloads or altering access times (`atime`), while red teams locate misconfigured SUID binaries (`find / -perm -4000 -type f`) in seconds.

Notice also how `.file2` wasn't protected by being a hidden dotfile: leading dots are strictly a user-space UI convention (`ls` hiding noise), never a kernel security boundary. Only filesystem permissions and ACLs enforce confidentiality.

## Password

> This is the password shown in my run; if yours differs, copy the one from your own terminal output.

```
HWasnPhtq9AVKe0dmk45nxy20cvUa6EG
```

**Troubleshooting**

* No results from `find`? → Ensure the **`c`** after `1033` (bytes), and include `! -executable` (if typing in double quotes or interactive zsh/bash history expansion, `\`-escape `\!` or use `-not -executable`).
* Unsure which one is text? → `file <path>` should say `ASCII text` (possibly with extra notes about long lines).
* Permission issues → Make sure you're the right user (`bandit5`) and running from the right working directory (`inhere/maybehere07/.file2` assumes home, while `./maybehere07/.file2` works inside `inhere`).

---

**Congrats 🎉** You found the uniquely matching file and can now play as **bandit6**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
