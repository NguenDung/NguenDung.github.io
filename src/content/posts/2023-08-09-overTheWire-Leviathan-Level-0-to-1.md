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
readingTime: 2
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

## A little bit of Theory

* **Backups** are often overlooked: if misconfigured, they may leak sensitive info.
* Recon basics:

  * `ls -la` → list files, including hidden ones.
  * `head file` → peek at large files without scrolling.
  * `grep pattern file` → search for useful keywords in big files.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/ls.1.html" target="_blank" rel="noopener">Linux man page — ls</a>
* <a href="https://www.gnu.org/software/coreutils/manual/html_node/head-invocation.html" target="_blank" rel="noopener">GNU coreutils — head</a>
* <a href="https://www.geeksforgeeks.org/techtips/grep-command-in-linux-with-examples/" target="_blank" rel="noopener">Grep basics</a>

---

## Solution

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
Lesson: **hidden backups = easy loot** if permissions are misconfigured.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

