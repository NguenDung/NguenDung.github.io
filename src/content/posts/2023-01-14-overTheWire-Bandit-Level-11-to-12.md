---
title: "OverTheWire Bandit — Level 11 → 12"
description: "A step by step tutorial for OverTheWire Bandit Level 11 → 12."
pubDate: "2023-04-14"
slug: "overTheWire-Bandit-Level-11-to-12"
category: "Linux"
series: "bandit"
seriesOrder: 12
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "encoding", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit12.html"
comments: true
readingTime: 2
---

## Login

Log in as **bandit11** using the password you just obtained from Level 10 → 11.

```bash
ssh bandit11@bandit.labs.overthewire.org -p 2220
# password: dtR173fZKb0RRsDFSGsg2RWnpNVj3qRr
```

> Why? Each Bandit level is a separate UNIX user. To solve 11 → 12, you must be the `bandit11` user.

## Task

![Task](/assets/images/bandit/level-11-to-12/task.jpg)

The password for the next level is stored in **`data.txt`**, where all letters (a–z, A–Z) have been rotated by **13** positions (**ROT13**).

## A little bit of Theory

* **ROT13** is a simple substitution cipher that rotates letters by 13 places. Applying ROT13 **twice** returns the original text.
* Decode ROT13 with **`tr`**:

  ```bash
  tr 'A-Za-z' 'N-ZA-Mn-za-m'
  ```

  The first character set is mapped to the second one, performing the rotation.
* Combine with pipes to transform file contents:

  ```bash
  cat data.txt | tr 'A-Za-z' 'N-ZA-Mn-za-m'
  ```

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/ROT13" target="_blank" rel="noopener">ROT13 (Wikipedia)</a>
* <a href="https://man7.org/linux/man-pages/man1/tr.1.html" target="_blank" rel="noopener">`tr` manual</a>

## Solution 

1. **Check the file is present**

   ```bash
   ls -l
   ```

   *Why?* Confirms `data.txt` exists and you’re in the right directory.

![ls data.txt](/assets/images/bandit/level-11-to-12/file.jpg)

2. **Decode with `tr`**

   ```bash
   cat data.txt | tr 'A-Za-z' 'N-ZA-Mn-za-m'
   ```

   *Why?* Maps each letter to the one 13 places away, revealing the plaintext containing the password.

![rot13 decode](/assets/images/bandit/level-11-to-12/succes.jpg)

3. **Copy the password** (no trailing spaces/newlines).

4. **Log into the next level (bandit12)**

   ```bash
   exit
   ssh bandit12@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

## Password

> This is the password shown in my run; if yours differs, copy the one from your own terminal output.

```
7x16WNeHIi5YkIhWsfFIqoognUTyj9Q4
```

**Troubleshooting**

* Garbled output? → Ensure you used **single quotes** and didn’t swap the two character sets.

* Some `tr` versions prefer two calls:

  ```bash
  cat data.txt | tr 'A-Z' 'N-ZA-M' | tr 'a-z' 'n-za-m'
  ```

* Nothing prints? → Verify `data.txt` isn’t empty and you’re in `/home/bandit11`.

---

**Congrats 🎉** You decoded the ROT13 text and can now play as **bandit12**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
