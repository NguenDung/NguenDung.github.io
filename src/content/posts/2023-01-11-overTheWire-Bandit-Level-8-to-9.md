---
title: "OverTheWire Bandit — Level 8 → 9"
description: "A step by step tutorial for OverTheWire Bandit Level 8 → 9."
pubDate: "2023-04-05"
slug: "overTheWire-Bandit-Level-8-to-9"
category: "Linux"
series: "bandit"
seriesOrder: 9
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit9.html"
comments: true
readingTime: 2
---

## Login

Log in as **bandit8** using the password you just obtained from Level 7 → 8.

```bash
ssh bandit8@bandit.labs.overthewire.org -p 2220
# password: dfwvzFQi4mU0wfNbFOe9RoWskMLg7eEc
````

> Why? Each Bandit level is a separate UNIX user. To solve 8 → 9, you must be the `bandit8` user.

## Task

![Task](/assets/images/bandit/level-8-to-9/task.jpg)

The password for the next level is stored in **`data.txt`** and is the **only line** that occurs **exactly once**.

## A little bit of Theory

* **`sort`** groups identical lines together (lexicographical order).
* **`uniq`** examines **adjacent** equal lines, so it works properly **after** `sort`.

  * `uniq -u` prints only lines that appear **once**.
  * `uniq -c` prints counts; can be combined with another `sort` to view frequencies.
* For speed and predictable ordering, you can use `LC_ALL=C sort`.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/sort.1.html" target="_blank" rel="noopener">`sort` manual</a>
* <a href="https://man7.org/linux/man-pages/man1/uniq.1.html" target="_blank" rel="noopener">`uniq` manual</a>
* <a href="https://ryanstutorials.net/linuxtutorial/piping.php" target="_blank" rel="noopener">Piping and Redirection </a>

## Solution 

1. **Confirm the file exists**

   ```bash
   ls -l
   ```

   *Why?* Sanity check before running heavy commands.

![ls data.txt](/assets/images/bandit/level-8-to-9/file.jpg)

2. **Find the line that appears exactly once**

   ```bash
   sort data.txt | uniq -u
   # or (locale-agnostic & often faster)
   LC_ALL=C sort data.txt | uniq -u
   ```

   *Why?* `sort` groups duplicates; `uniq -u` keeps strictly-unique lines.

![sort](/assets/images/bandit/level-8-to-9/succes.jpg)

3. **(Optional) Inspect counts to be sure**

   ```bash
   LC_ALL=C sort data.txt | uniq -c | sort -n
   # then pick the one with count 1 (print only the line):
   LC_ALL=C sort data.txt | uniq -c | awk '$1==1{$1=""; sub(/^ /,""); print}'
   ```

   *Why?* Good when you want to verify there’s exactly one unique line.

4. **Copy the password** (no extra spaces/newlines).

5. **Log into the next level (bandit9)**

   ```bash
   exit
   ssh bandit9@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

## Password

> This is the password shown in my run; if yours differs, copy the one from your own terminal output.

```
4CKMh1JI91bUIZZPXDqGanal4xvAg0JM
```

**Troubleshooting**

* Using `sort -u`? → That removes duplicates but still **keeps one copy** of repeated lines; you want lines that occur **only once** → use `uniq -u`.
* Slow `sort`? → Use `LC_ALL=C sort` to avoid locale collation overhead.
* Garbled output? → Check for weird control characters with `cat -A data.txt | head`.

---

**Congrats 🎉** You sifted through a massive file and found the unique line — on to **bandit9**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

