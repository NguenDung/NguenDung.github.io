---
title: "OverTheWire Bandit — Level 26 → 27"
description: "A step by step tutorial for OverTheWire Bandit Level 26 → 27."
pubDate: "2023-06-09"
slug: "overTheWire-Bandit-Level-26-to-27"
category: "Linux"
series: "bandit"
seriesOrder: 27
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "suid", "networking", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit27.html"
comments: true
readingTime: 2
---

## Login

Log in as **bandit26** (use the key from Level 25 → 26, or the password if you have it).

```bash
ssh -i bandit26.sshkey -p 2220 bandit26@localhost
# or
ssh bandit26@bandit.labs.overthewire.org -p 2220
# password: s0773xxkk0MXfdqOfPRVr9L3jJBUOgCZ
````

> Why? Each Bandit level is a separate UNIX user. To solve 26 → 27, you must be the `bandit26` user first.

## Task

![Task placeholder](/assets/images/bandit/level-26-to-27/task.jpg)

“Good job getting a shell! Now hurry and grab the password for **bandit27**.”
You’ll find a helper binary in bandit26’s home that can **run commands as bandit27**.

## A little bit of Theory

* In Level 25 → 26, we escaped the restricted shell (`/usr/bin/showtext`) via **`more → v → vim → :set shell=/bin/bash → :shell`** to get a real shell.
* In this level, the file **`bandit27-do`** in bandit26’s home is a **setuid-style helper** that runs **any command as `bandit27`**.
* So we can simply use it to read `/etc/bandit_pass/bandit27`.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/more.1.html" target="_blank" rel="noopener">`more(1)` manual</a>
* <a href="https://vimhelp.org/" target="_blank" rel="noopener">Vim help</a>

## Solution

1. **Ensure you really have an interactive shell as bandit26**

   If you get kicked out right away (because of `showtext`), **shrink your terminal** so `more` shows `--More--`, press **`v`** to open Vim, then:

   ```
   :set shell=/bin/bash
   :shell
   ```

   *Why?* This is the same escape from Level 25 → 26 to obtain a usable shell.


2. **List the home directory and discover the helper**

   ```bash
   ls -la
   ```

   You should see **`bandit27-do`** and `text.txt`.

   *Why?* The filename hints it runs commands **as bandit27**.

3. **Check what the helper does**

   ```bash
   ./bandit27-do
   # or: strings ./bandit27-do
   ```

   You’ll see usage like:

   ```
   Run a command as another user.
     Example: ./bandit27-do id
   ```

   *Why?* Confirms it runs arbitrary commands with bandit27’s privileges.

4. **Verify effective user**

   ```bash
   ./bandit27-do id
   ```

   *Why?* Sanity-check that commands run as **bandit27**.

5. **Read the password for bandit27 using the helper**

   ```bash
   ./bandit27-do cat /etc/bandit_pass/bandit27
   ```

   *Why?* This prints the next level’s password with bandit27’s permissions.

   ![password read placeholder](/assets/images/bandit/level-26-to-27/read.jpg)

## Password

> Paste here the exact line printed by the helper (of course from your own run).

```
upsNCc7vzaRDx6oZC6GiR6ERwe1MowGB
```

**Troubleshooting**

* **Still stuck in `showtext`?** → Make the terminal short, press **`v`** to open Vim, then `:set shell=/bin/bash` and `:shell`.
* **`Permission denied` executing `./bandit27-do`** → Ensure you’re in **`/home/bandit26`** and the file is executable. If needed, run it with the absolute path:
  `/home/bandit26/bandit27-do cat /etc/bandit_pass/bandit27`
* **Got the wrong password?** → Double-check you ran the helper on `/etc/bandit_pass/bandit27` (not `bandit26`).

---

**Congrats 🎉** You leveraged the `bandit27-do` helper to execute as **bandit27** and retrieved the next credentials!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
