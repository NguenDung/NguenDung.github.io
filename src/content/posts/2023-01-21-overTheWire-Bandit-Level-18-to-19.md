---
title: "OverTheWire Bandit — Level 18 → 19"
description: "A step by step tutorial for OverTheWire Bandit Level 18 → 19."
pubDate: "2023-05-10"
slug: "overTheWire-Bandit-Level-18-to-19"
category: "Linux"
series: "bandit"
seriesOrder: 19
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "ssh", "permissions"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit19.html"
comments: true
readingTime: 2
---

## Login

Log in as **bandit18** using the password you obtained from Level 17 → 18.

```bash
ssh bandit18@bandit.labs.overthewire.org -p 2220
# password: x2gLTTjFwMOhQ8oWNbMN362QKxfRqGlO
````

> Why? Each Bandit level is a separate UNIX user. To solve 18 → 19, you must be the `bandit18` user.

## Task

![Task placeholder](/assets/images/bandit/level-18-to-19/task.jpg)

The password for the next level is stored in a file called **`readme`** in the home directory.
**Problem:** Someone modified **`.bashrc`** to **log you out immediately** on SSH login.

## A little bit of Theory

* **Interactive shells** read `~/.bashrc` and can be scripted to `exit` right away (you’ll see `Byebye!`).
* You can **bypass interactive login** by asking SSH to **run a command directly** (non-interactive), e.g. `cat readme`.
* Alternatives: **`scp`**/`sftp` to pull the file without opening an interactive shell.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/ssh.1.html" target="_blank" rel="noopener">`ssh` manual</a>
* <a href="https://man7.org/linux/man-pages/man1/scp.1.html" target="_blank" rel="noopener">`scp` manual</a>
* <a href="https://man7.org/linux/man-pages/man1/sftp.1.html" target="_blank" rel="noopener">`sftp` manual</a>

## Solution

1. **Observe the trap (optional)**

   ```bash
   ssh bandit18@bandit.labs.overthewire.org -p 2220
   ```

   *Why?* You’ll be kicked out immediately due to `.bashrc`. That’s the point of the level.

   ![Byebye placeholder](/assets/images/bandit/level-18-to-19/bye.jpg)

2. **(Option A) Run a remote command with SSH (recommended)**

   ```bash
   ssh -p 2220 bandit18@bandit.labs.overthewire.org 'cat readme'
   ```

   *Why?* This executes `cat readme` **without** launching an interactive shell, so `.bashrc` doesn’t log you out.
   If you prefer absolute paths:

   ```bash
   ssh -p 2220 bandit18@bandit.labs.overthewire.org 'cat /home/bandit18/readme'
   ```

   ![ssh-cat placeholder](/assets/images/bandit/level-18-to-19/a.jpg)

3. **(Option B) Copy the file out with `scp`**

   *To stdout:*

   ```bash
   scp -P 2220 bandit18@bandit.labs.overthewire.org:readme -
   ```

   *To a local file:*

   ```bash
   scp -P 2220 bandit18@bandit.labs.overthewire.org:readme ./bandit19.pass
   cat ./bandit19.pass
   ```

   ![scp placeholder](/assets/images/bandit/level-18-to-19/b.jpg)

4. **(Option C) Use `sftp`**

   ```bash
   sftp -P 2220 bandit18@bandit.labs.overthewire.org
   sftp> get readme -
   sftp> bye
   ```

   ![sftp placeholder](/assets/images/bandit/level-18-to-19/c.jpg)

5. **Copy the password** printed from the file (no trailing spaces/newlines).

6. **Log into the next level (bandit19)**

   ```bash
   ssh bandit19@bandit.labs.overthewire.org -p 2220
   # paste the password you just extracted
   ```


## Password

> This is the password from my run; if yours differs, use the one your terminal printed.

```
cGWpMaKXVwDUNgPAVJbWYuGHVn9zl3j8
```

**Troubleshooting**

* **Still seeing `Byebye!`?** → Ensure you used the **remote command** form (quotes matter):
  `ssh -p 2220 bandit18@bandit.labs.overthewire.org 'cat readme'`
* **Permission denied (publickey)?** → You accidentally tried logging with a key instead of a password. Use the password from 17 → 18.
* **Weird characters/newlines** → Re-run and copy only the line printed by `cat readme`.
* **Command not found** → Use absolute path: `'/bin/cat /home/bandit18/readme'`.

---

## Copy-paste quick run (one shot)

```bash
# Print the password without opening an interactive shell
ssh -p 2220 bandit18@bandit.labs.overthewire.org 'cat /home/bandit18/readme'

# Then log into the next level:
# ssh bandit19@bandit.labs.overthewire.org -p 2220
# (paste the printed line as the password)
```

---

**Congrats 🎉** You bypassed the interactive shell trap and extracted the next password — welcome to **bandit19**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

