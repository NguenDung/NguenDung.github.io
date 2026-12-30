---
title: "OverTheWire Bandit — Level 9 → 10"
description: "A step by step tutorial for OverTheWire Bandit Level 9 → 10."
pubDate: "2023-04-08"
slug: "overTheWire-Bandit-Level-9-to-10"
category: "Linux"
series: "bandit"
seriesOrder: 10
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit10.html"
comments: true
readingTime: 2
---

## Login

Log in as **bandit9** using the password you just obtained from Level 8 → 9.

```bash
ssh bandit9@bandit.labs.overthewire.org -p 2220
# password: 4CKMh1JI91bUIZZPXDqGanal4xvAg0JM
````

> Why? Each Bandit level is a separate UNIX user. To solve 9 → 10, you must be the `bandit9` user.

## Task

![Task](/assets/images/bandit/level-9-to-10/task.jpg)

The password for the next level is stored in **`data.txt`** and appears as a **human-readable string preceded by several `=` characters**.

## A little bit of Theory

* **`strings`** extracts printable (ASCII) sequences from a (possibly) binary file.

  * Minimum length: `-n 4` (often default).
  * Show offsets (optional): `-t x` (hex) or `-t d` (decimal).
* **`grep`** filters lines by pattern.

  * Regex for three-or-more equals signs: `-E '={3,}'`
* Pipe `strings` → `grep` to cut noise fast.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/strings.1.html" target="_blank" rel="noopener">`strings` manual</a>
* <a href="https://man7.org/linux/man-pages/man1/grep.1.html" target="_blank" rel="noopener">`grep` manual</a>
* <a href="https://ryanstutorials.net/linuxtutorial/piping.php" target="_blank" rel="noopener">Piping and Redirection</a>

## Solution

1. **Confirm the file is present**

   ```bash
   ls -l
   ```

   *Why?* Sanity check that `data.txt` exists and you’re in the right place.

![ls data.txt](/assets/images/bandit/level-9-to-10/file.jpg)

2. **Extract printable strings and look for `===`**

   ```bash
   strings data.txt | grep -E '={3,}'
   # or, slightly stricter to capture the token after the equals:
   strings data.txt | grep -E '={3,}[A-Za-z0-9+/=]{8,}'
   ```

   *Why?* `strings` surfaces human-readable chunks; `grep` narrows to the few lines preceded by equals signs.

![strings + grep](/assets/images/bandit/level-9-to-10/succes.jpg)

3. **(Optional) Show offsets**

   ```bash
   strings -t x data.txt | grep -E '={3,}'
   ```

   *Why?* Offsets help you verify where the readable text sits inside the file (not required to solve).

4. **Copy the password** (no extra spaces/newlines).

5. **Log into the next level (bandit10)**

   ```bash
   exit
   ssh bandit10@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

## Password

> This is the password shown in my run; if yours differs, copy the one from your own terminal output.

```
FGUW5ilLVJrxX9kMYMmlN4MgbpfMiqey
```

**Troubleshooting**

* Too much output from `strings`? → Add the filter: `grep -E '={3,}'`.
* Still nothing? → Try the looser `grep '==='` (regex flavors differ slightly).
* Odd characters? → Force C locale: `LC_ALL=C strings data.txt | grep '==='`.

---

**Congrats 🎉** You carved the hidden text out of a binary and can now play as **bandit10**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

