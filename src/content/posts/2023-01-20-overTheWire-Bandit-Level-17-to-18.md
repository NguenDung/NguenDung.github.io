---
title: "OverTheWire Bandit — Level 17 → 18"
description: "A step by step tutorial for OverTheWire Bandit Level 17 → 18."
pubDate: "2023-05-08"
slug: "overTheWire-Bandit-Level-17-to-18"
category: "Linux"
series: "bandit"
seriesOrder: 18
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "ssh", "rsa"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit18.html"
comments: true
readingTime: 2
---

## Login

Log in as **bandit17** using the private key you obtained from Level 16 → 17.

```bash
ssh -i ./bandit17.key bandit17@bandit.labs.overthewire.org -p 2220
# auth: use the RSA private key from the previous level
````

> Why? Each Bandit level is a separate UNIX user. To solve 17 → 18, you must be the `bandit17` user.

## Task

![Task placeholder](/assets/images/bandit/level-17-to-18/task.jpg)

There are **two files** in your home directory: **`passwords.old`** and **`passwords.new`**.
The password for the next level is the **only line that exists in `passwords.new` but not in `passwords.old`**.

## A little bit of Theory

* `diff` shows line-by-line differences between two files. With unified format (`-u`), new lines are prefixed with `+`.
* `grep -Fxv -f A B` prints lines in **B** that **do not appear** in **A**:

  * `-F` fixed strings, `-x` whole line match, `-v` invert match, `-f A` read patterns from file A.
* `comm` compares **sorted** files: `comm -13 <(sort A) <(sort B)` = lines **unique to B**.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/diff.1.html" target="_blank" rel="noopener">`diff` manual</a>
* <a href="https://man7.org/linux/man-pages/man1/grep.1.html" target="_blank" rel="noopener">`grep` manual</a>
* <a href="https://man7.org/linux/man-pages/man1/comm.1.html" target="_blank" rel="noopener">`comm` manual</a>

## Solution

1. **List files to confirm they exist**

   ```bash
   ls -l
   ```

   *Why?* Sanity check: both `passwords.old` and `passwords.new` should be here.

   ![List files placeholder](/assets/images/bandit/level-17-to-18/ls.jpg)

2. **(Option A) Use `grep` to print the new unique line**

   ```bash
   grep -Fxv -f passwords.old passwords.new
   ```

   *Why?* Prints exactly the line that appears **only** in `passwords.new` — that line **is the password**.

   ![grep placeholder](/assets/images/bandit/level-17-to-18/a.jpg)

3. **(Option B) Use `diff -u` and filter the `+` line**

   ```bash
   diff -u passwords.old passwords.new | grep '^+' | grep -v '+++ ' | cut -c2-
   ```

   *Why?* Unified diff shows additions with `+`. We drop the header (`+++`) and the leading `+`.

   ![diff placeholder](/assets/images/bandit/level-17-to-18/b.jpg)

4. **(Option C) Use `comm` (requires sorted input)**

   ```bash
   comm -13 <(sort passwords.old) <(sort passwords.new)
   ```

   *Why?* Column 3 (`-13`) = lines unique to the second file.

   ![comm placeholder](/assets/images/bandit/level-17-to-18/c.jpg)

5. **Copy the password** (no trailing spaces/newlines).

6. **Log into the next level (bandit18)**

   ```bash
   exit   # go back to your local shell
   ssh bandit18@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

## Password

> This is the password from my run; if yours differs, use the one your terminal printed.

```
x2gLTTjFwMOhQ8oWNbMN362QKxfRqGlO
```

**Troubleshooting**

* **Nothing prints?** → Make sure you didn’t swap file order. It must be **`-f passwords.old passwords.new`**.
* **Multiple lines printed?** → Your files might contain duplicates or trailing spaces. Normalize first:

  ```bash
  sed -e 's/[[:space:]]\+$//' passwords.old > old.norm
  sed -e 's/[[:space:]]\+$//' passwords.new > new.norm
  grep -Fxv -f old.norm new.norm
  ```
* **`comm` returns unexpected output** → Remember both inputs must be **sorted**.
* **Clipboard issues** → Use the mouse to select and copy only the password line; avoid extra spaces.
* **Note from Bandit site**: If you already solved this level and see `Byebye!` when trying to log into bandit18 later, that’s tied to the next level’s twist (bandit19). Keep going.

---

## Copy-paste quick run (one shot)

```bash
# Print the password (the line present in passwords.new but not in passwords.old)
grep -Fxv -f passwords.old passwords.new

# Then, from your local shell:
# ssh bandit18@bandit.labs.overthewire.org -p 2220
# (paste the line as the password when prompted)
```

---

**Congrats 🎉** You diffed the files and extracted the next password — welcome to **bandit18**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)


