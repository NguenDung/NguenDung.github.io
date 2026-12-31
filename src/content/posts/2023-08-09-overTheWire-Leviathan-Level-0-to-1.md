---
title: "OverTheWire Leviathan — Level 0 → 1"
description: "A step by step tutorial for OverTheWire Leviathan Level 0 → 1."
pubDate: "2023-11-22"
slug: "overTheWire-Leviathan-Level-0-to-1"
category: "Linux"
series: "leviathan"
seriesOrder: 1
difficulty: "Beginner"
tags: ["overthewire", "linux", "recon", "bash-cli", "ssh"]
officialUrl: "https://overthewire.org/wargames/leviathan/leviathan1.html"
comments: true
readingTime: 5
---

---

## Login

```bash
ssh leviathan0@leviathan.labs.overthewire.org -p 2223
# password: leviathan0
```

> Each level is a separate UNIX account. The goal is always to find the password for the **next level user**.

---

## Task

OTW description:

> “Your first job is to find the password for leviathan1 somewhere on the system.”

So this is a **recon challenge**: explore files, look for backups, and dig into hidden directories.

---

## Permissions Under the Hood: Linux VFS and Discretionary Access Control

* **Discretionary Access Control (DAC):** Every file and directory inode on Linux stores three permission triads—**owner**, **group**, and **others**—along with an owning UID and GID. When a process calls `openat()` or `chdir()`, the Virtual File System (**VFS**) evaluates those bits in strict order: if your process UID matches the file owner, only the owner triad applies; otherwise, if your primary or supplementary GIDs match the file group, the group triad applies; otherwise, it falls back to the "others" triad.
* **Directory `r` vs `x` bits (and why dotfiles aren't security):**

  * On a **directory**, `r` (`04`) lets you list filenames inside it (`getdents64`, used by `ls`), while `x` (`01`) is the **traverse/search** bit required to resolve pathnames through it (`cd` or opening a child file). A directory with `r-x` for a group lets group members both list entries and open known files inside, without letting them create or delete files (`w`).
  * Prefixing a directory with `.` (like `.backup`) is purely a user-space convention in `ls` and shell globbing (`*`). The kernel treats `.backup` identically to any other directory inode; omitting `-a` on `ls` simply skips entries whose names begin with `.`.
  * Dumping a 133 KB HTML file with `cat` floods scrollback, so we pair `head` (which stops after 10 lines to identify the format) with `grep` (which streams the file line-by-line via `read()` syscalls and prints only matching lines):

```text
Process: uid=leviathan0, gid=leviathan0
   │
   ├──▶ .backup (drwxr-x---  owner=leviathan1  group=leviathan0)
   │       └─ uid != owner, gid == group → group triad "r-x" allows ls & cd
   │
   └──▶ bookmarks.html (-rw-r-----  owner=leviathan1  group=leviathan0)
           └─ uid != owner, gid == group → group triad "r--" allows read()
```

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/ls.1.html" target="_blank" rel="noopener">Linux man page — ls</a>
* <a href="https://www.gnu.org/software/coreutils/manual/html_node/head-invocation.html" target="_blank" rel="noopener">GNU coreutils — head</a>
* <a href="https://www.geeksforgeeks.org/techtips/grep-command-in-linux-with-examples/" target="_blank" rel="noopener">Grep basics</a>

---

## Step-by-Step Recon

1. **List your home directory**

   ```bash
   ls -la
   ```

   *Why?* The `.backup` folder is owned by `leviathan1` but group-readable by `leviathan0`. That’s our entry point.

   Output (excerpt):

   ```
   drwxr-x---  2 leviathan1 leviathan0 4096 Aug 15 13:17 .backup
   ...
   ```

   ![ls output](/assets/images/leviathan/level-0-to-1/ls.jpg)

   → Found a hidden folder: `.backup`.

---

2. **Inspect `.backup`**

   ```bash
   cd .backup
   ls -la
   ```

   *Why?* We find a big `bookmarks.html`. Manually reading \~130k lines isn’t smart.

   Output:

   ```
   -rw-r----- 1 leviathan1 leviathan0 133259 Aug 15 13:17 bookmarks.html
   ```

   ![backup folder](/assets/images/leviathan/level-0-to-1/backup.jpg)

---

3. **Peek inside**

   Shows Netscape bookmark format. So this is just a long list of saved URLs.

   ```bash
   head bookmarks.html
   ```

   *Why?* Understanding file type helps decide search strategy.

   ![head output](/assets/images/leviathan/level-0-to-1/head.jpg)

---

4. **Search for “leviathan”**

   ```bash
   grep leviathan bookmarks.html
   ```

   *Why?* Searching for “leviathan” in bookmarks is logical — the file likely references the wargame and may leak a password.

   Output:

   ```
   <DT><A HREF="http://leviathan.labs.overthewire.org/passwordus.html | This will be fixed later, the password for leviathan1 is 3QJ3TgzHDq" ...
   ```

   ![grep output](/assets/images/leviathan/level-0-to-1/grep.jpg)

   Boom 💥 Found the line with the password for **leviathan1**!

---

## Companion File Inspection Tools

Before grepping blindly or assuming a file is plain text, a few quick companion tools save time on unfamiliar targets:

* **`file bookmarks.html`** — inspects magic bytes and content headers so you know whether a file is ASCII/HTML text, a compressed archive, or a compiled ELF binary before printing it to your terminal.
* **`stat .backup/bookmarks.html`** — displays the exact octal mode (`0640`), numeric UID/GID, byte size, and modification timestamps (`mtime`/`ctime`), making it obvious whether a backup was left readable to a shared group.
* **`wc -l bookmarks.html`** — counts total lines so you know immediately whether a file is small enough for `less` or large enough to filter with `grep -i -n` (case-insensitive with line numbers).
* **`find . -maxdepth 2 -readable`** — quickly surfaces every file or directory inside your home tree that your current user or group can read, even across nested hidden directories.

---

## Defensive Takeaway: Backup Hygiene and Group Permissions

This challenge mirrors a common real-world exposure class: **excessive permissions on backup artifacts (CWE-276 / CWE-530)**. Notice why `leviathan0` was able to read `bookmarks.html` at all: the file belonged to `leviathan1`, yet its group ownership was set to `leviathan0` with mode `0640` (`-rw-r-----`). Meanwhile, the plaintext password sat inside an unencrypted Netscape bookmarks export—just like real incidents where developers leave browser profiles, `.env.bak` copies, or database dumps in shared directories.

To eliminate this bug class in production:

1. **Lock down backup `umask` and ownership:** Automated backup scripts and admin exports containing secrets should enforce `umask 0077` (`0700` for directories, `0600` for files) owned strictly by the target service account, never shared with an unprivileged group.
2. **Never store credentials in convenience exports:** Bookmarks, shell history (`.bash_history`), and plaintext config backups are prime post-exploitation loot; secrets belong in dedicated secret managers or encrypted vaults, not URL query strings or HTML files.

---

## Password

```
3QJ3TgzHDq
```

---

## Troubleshooting

* **Didn’t find `.backup`?** → Ensure you ran `ls -la` (plain `ls` won’t show hidden dirs).
* **File too big to read manually?** → Use `head`, `tail`, `grep`.
* **`grep` returns nothing?** → Try broader keywords like `pass`, `password`, or `leviathan`.

---

## Copy-paste quick run

```bash
ssh leviathan0@leviathan.labs.overthewire.org -p 2223
# password: leviathan0

ls -la
cd .backup
grep leviathan bookmarks.html
# → password: 3QJ3TgzHDq

ssh leviathan1@leviathan.labs.overthewire.org -p 2223
# password: 3QJ3TgzHDq
```

---

🎉 Congrats — you completed Leviathan **Level 0 → 1**.
The main lesson here is straightforward: "hidden" dotfiles offer zero access control, and a single permissive group bit (`0640` / `0750`) turns a forgotten backup into an immediate credential leak.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

