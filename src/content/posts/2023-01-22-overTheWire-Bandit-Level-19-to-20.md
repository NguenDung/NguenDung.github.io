---
title: "OverTheWire Bandit — Level 19 → 20"
description: "A step by step tutorial for OverTheWire Bandit Level 19 → 20."
pubDate: "2023-05-14"
slug: "overTheWire-Bandit-Level-19-to-20"
category: "Linux"
series: "bandit"
seriesOrder: 20
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "suid", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit20.html"
comments: true
readingTime: 2
---

## Login

Log in as **bandit19** using the password you obtained from Level 18 → 19.

```bash
ssh bandit19@bandit.labs.overthewire.org -p 2220
# password: cGWpMaKXVwDUNgPAVJbWYuGHVn9zl3j8
````

> Why? Each Bandit level is a separate UNIX user. To solve 19 → 20, you must be the `bandit19` user.

## Task

![Task placeholder](/assets/images/bandit/level-19-to-20/task.jpg)

There is a **setuid helper binary** in your home directory: **`bandit20-do`**.
It runs a command **as user `bandit20`**.
The password for the next level is stored in **`/etc/bandit_pass/bandit20`**. Use the helper to read it.

## A little bit of Theory

* **setuid**: if an executable has the **s** bit on user perms (e.g., `-rwsr-x---`), it runs **with the file owner’s EUID**.
  Here, `bandit20-do` is owned by `bandit20`, so commands it executes run as `bandit20`.
* The helper likely takes a command line such as:

  ```bash
  ./bandit20-do <command> [args...]
  ```

  so we can have it run `/bin/cat /etc/bandit_pass/bandit20`.

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Setuid" target="_blank" rel="noopener">setuid (Wikipedia)</a>
* <a href="https://man7.org/linux/man-pages/man1/ls.1.html" target="_blank" rel="noopener">`ls` manual</a> · <a href="https://man7.org/linux/man-pages/man1/id.1.html" target="_blank" rel="noopener">`id` manual</a>

## Solution

1. **Inspect the helper binary**

   ```bash
   ls -l
   ```

   *Why?* You should see `bandit20-do` with the **s** bit set (`rws`).

   ![ls placeholder](/assets/images/bandit/level-19-to-20/ls.jpg)

2. **Read the built-in usage (optional)**

   ```bash
   ./bandit20-do
   # or try a harmless command:
   ./bandit20-do id
   ```

   *Why?* Confirms it runs as `bandit20` (look for `uid=11020(bandit20)` in output).

   ![usage/id placeholder](/assets/images/bandit/level-19-to-20/id.jpg)

3. **Use the helper to print the password file**

   ```bash
   ./bandit20-do /bin/cat /etc/bandit_pass/bandit20
   ```

   *Why?* We ask it to execute `cat` **as bandit20**, so it can read that file.

   ![cat placeholder](/assets/images/bandit/level-19-to-20/cat.jpg)

4. **Copy the password** (no trailing spaces/newlines).

5. **Log into the next level (bandit20)**

   ```bash
   exit
   ssh bandit20@bandit.labs.overthewire.org -p 2220
   # paste the password you just printed
   ```

## Password

> This is the password from my run; if yours differs, use the one your terminal printed.

```
0qXahG8ZjOVMN9Ghs7iOWsCfZyXOUbYO
```

**Troubleshooting**

* **“Permission denied” when reading the file** → You forgot to use the helper or used plain `cat`. Must be:

  ```bash
  ./bandit20-do /bin/cat /etc/bandit_pass/bandit20
  ```
* **“No such file or directory”** → Double-check the exact path `/etc/bandit_pass/bandit20` and that you ran `./bandit20-do` from `~`.
* **Helper says “Run a command as another user” and exits** → You didn’t pass a command; try `./bandit20-do id` first.
* **Command not found** → Use **absolute path** `/bin/cat` to avoid PATH issues.

---

**Congrats 🎉** You used a setuid helper to execute a command as another user — welcome to **bandit20**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)


