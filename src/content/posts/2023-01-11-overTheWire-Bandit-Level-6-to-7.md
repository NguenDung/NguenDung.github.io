---
title: "OverTheWire Bandit — Level 6 → 7"
description: "A step by step tutorial for OverTheWire Bandit Level 6 → 7."
pubDate: "2023-03-29"
slug: "overTheWire-Bandit-Level-6-to-7"
category: "Linux"
series: "bandit"
seriesOrder: 7
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit7.html"
comments: true
readingTime: 2
---

## Login

Log in as **bandit6** using the password you just obtained from Level 5 → 6.

```bash
ssh bandit6@bandit.labs.overthewire.org -p 2220
# password: HWasnPhtq9AVKe0dmk45nxy20cvUa6EG
````

> Why? Each Bandit level is a separate UNIX user. To solve 6 → 7, you must be the `bandit6` user.

## Task

![Task](/assets/images/bandit/level-6-to-7/task.jpg)

The password for the next level is stored **somewhere on the server** and the file has **all** of these properties:

* **owned by user** `bandit7`
* **owned by group** `bandit6`
* **33 bytes** in size

## A little bit of Theory

* Use **`find`** to search from the filesystem root `/` with multiple predicates:

  * Owner: `-user bandit7`
  * Group: `-group bandit6`
  * Size: `-size 33c` (the `c` means **bytes**)
  * Regular file (defensive): `-type f`
* Searching from `/` will hit many restricted dirs and print errors. Suppress those **stderr** messages with:

  ```bash
  2>/dev/null
  ```
* Full example:

  ```bash
  find / -type f -user bandit7 -group bandit6 -size 33c 2>/dev/null
  ```
* After you get the path, **`cat <path>`** to reveal the password.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/find.1.html" target="_blank" rel="noopener">`find` command manual</a>
* <a href="https://www.google.com/search?q=2%3E%2Fdev%2Fnull+meaning" target="_blank" rel="noopener">What does `2>/dev/null` mean?</a>

## Solution 

1. **Run `find` from the root with all constraints**

   ```bash
   find / -type f -user bandit7 -group bandit6 -size 33c 2>/dev/null
   ```

   *Why?* Walks the whole filesystem, returning only regular files that match the exact owner, group, and size.

![find result](/assets/images/bandit/level-6-to-7/file.jpg)

   *Example output (from my run):*

   ```
   /var/lib/dpkg/info/bandit7.password
   ```

2. **Print the password**

   ```bash
   cat /var/lib/dpkg/info/bandit7.password
   # use the actual path you found in Step 1
   ```

   *Why?* The matching file contains the next level’s password.

![cat target](/assets/images/bandit/level-6-to-7/succes.jpg)

3. **Copy the password** (no extra spaces/newlines).

4. **Log into the next level (bandit7)**

   ```bash
   exit
   ssh bandit7@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

## Password

> This is the password shown in my run; if yours differs, copy the one from your own terminal output.

```
morbNTDkSW6jIlUc0ymOdMaLnOlFVAaj
```

**Troubleshooting**

* Tons of “Permission denied”? → Keep `2>/dev/null` to silence stderr; the valid result will still print.
* No result? → Double-check predicates (`-user bandit7 -group bandit6 -size 33c -type f`) and ensure the `c` suffix is present.
* Multiple hits? → Very unlikely; if it happens, `ls -l <path>` to confirm owner/group/size = 33 bytes.

---

**Congrats 🎉** You hunted across the filesystem and can now play as **bandit7**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
