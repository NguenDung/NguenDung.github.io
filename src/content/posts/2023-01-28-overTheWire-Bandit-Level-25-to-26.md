---
title: "OverTheWire Bandit — Level 25 → 26"
description: "A step by step tutorial for OverTheWire Bandit Level 25 → 26."
pubDate: "2023-06-04"
slug: "overTheWire-Bandit-Level-25-to-26"
category: "Linux"
series: "bandit"
seriesOrder: 26
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "ssh", "permissions", "networking"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit26.html"
comments: true
readingTime: 2
---

## Login

Log in as **bandit25** using the password you obtained from Level 24 → 25.

```bash
ssh bandit25@bandit.labs.overthewire.org -p 2220
# password: iCi86ttT4KSNe1armKiwbQNmB3YJP3q4
````

> Why? Each Bandit level is a separate UNIX user. To solve 25 → 26, you must be the `bandit25` user.

## Task

![Task placeholder](/assets/images/bandit/level-25-to-26/task.jpg)

The home directory contains a **private SSH key** for `bandit26`.
However, the login shell of bandit26 is set to **`/usr/bin/showtext`**, which only runs the pager `more` on a file and then exits.
Your job is to figure out how to break out of this restricted environment and obtain the password for **bandit26**.

## A little bit of Theory

* **Shell override**: instead of `/bin/bash`, bandit26’s shell is `/usr/bin/showtext`.
* The script `/usr/bin/showtext` simply executes `more ~/text.txt`.
* **Pager trick**: when `more` is interactive (`--More--`), you can press **`v`** to launch **vim**.
* From vim, you can spawn a real shell with `:!bash`.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/more.1.html" target="_blank" rel="noopener">`more(1)` manual</a>
* <a href="https://www.vim.org/docs.php" target="_blank" rel="noopener">Vim documentation</a>

## Solution

1. **Inspect the home directory**

   ```bash
   ls -la
   ```

   *Why?* Confirms the presence of the `bandit26.sshkey` file needed to connect.

   ![ls placeholder](/assets/images/bandit/level-25-to-26/ls.jpg)

2. **Check the shell of bandit26**

   ```bash
   grep '^bandit26:' /etc/passwd
   ```

   Output shows:

   ```
   bandit26:x:11026:11026:bandit level 26:/home/bandit26:/usr/bin/showtext
   ```

   *Why?* Confirms that bandit26 does not use `/bin/bash` but `/usr/bin/showtext`.

   ![passwd placeholder](/assets/images/bandit/level-25-to-26/passwd.jpg)

3. **Inspect the showtext script**

   ```bash
   cat /usr/bin/showtext
   ```

   It runs:

   ```bash
   #!/bin/sh
   export TERM=linux
   exec more ~/text.txt
   exit 0
   ```

   *Why?* Shows that bandit26 will always be dropped into `more text.txt`.

   ![showtext placeholder](/assets/images/bandit/level-25-to-26/showtext.jpg)

4. **Login as bandit26 with the SSH key**

   ```bash
   ssh -i bandit26.sshkey -p 2220 bandit26@localhost
   ```

   *Why?* Connects using the provided private key instead of a password.

   If your terminal is tall, `more` prints the whole file and exits immediately.
   → **Fix:** resize your terminal to \~10 lines tall so `more` shows `--More--`.

   ![ssh placeholder](/assets/images/bandit/level-25-to-26/ssh.jpg)

5. **Escape into vim, then bash**

   * Inside `more`, press **`v`** → this opens vim.
   * In vim, type:

     ```
    :set shell=/bin/bash
    :shell
     ```

   *Why?* This spawns a new shell, giving you full access as bandit26.

   ![vim escape placeholder](/assets/images/bandit/level-25-to-26/vim.jpg)

6. **Read the password**

   ```bash
   cat /etc/bandit_pass/bandit26
   ```

   Output:

   ```
   s0773xxkk0MXfdqOfPRVr9L3jJBUOgCZ
   ```

   *Why?* Prints the password for the next level.

   ![password placeholder](/assets/images/bandit/level-25-to-26/password.jpg)

## Password

> This is the password I got; copy yours from your own run.

```
s0773xxkk0MXfdqOfPRVr9L3jJBUOgCZ
```

**Troubleshooting**

* **Immediately disconnected?** → Shrink your terminal window so `more` pauses with `--More--`.
* **Can’t escape?** → Be sure you’re inside `more`. Press `v` to open vim, then `:!bash`.
* **Permission errors on ssh key** → Ignore; key is already properly restricted.

---

**Congrats 🎉** You successfully escaped a restricted shell using `more → vim → bash` and obtained the credentials for **bandit26**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

