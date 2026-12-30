---
title: "OverTheWire Bandit — Level 10 → 11"
description: "A step by step tutorial for OverTheWire Bandit Level 10 → 11."
pubDate: "2023-04-12"
slug: "overTheWire-Bandit-Level-10-to-11"
category: "Linux"
series: "bandit"
seriesOrder: 11
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "encoding", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit11.html"
comments: true
readingTime: 2
---

## Login

Log in as **bandit10** using the password you just obtained from Level 9 → 10.

```bash
ssh bandit10@bandit.labs.overthewire.org -p 2220
# password: FGUW5ilLVJrxX9kMYMmlN4MgbpfMiqey
````

> Why? Each Bandit level is a separate UNIX user. To solve 10 → 11, you must be the `bandit10` user.

## Task

![Task](/assets/images/bandit/level-10-to-11/task.jpg)

The password for the next level is stored in **`data.txt`**, which contains **Base64-encoded** data.

## A little bit of Theory

* **Base64** is an encoding scheme (not encryption) that maps binary to 64 printable characters.
* On Linux, use the `base64` utility:

  * **Decode**: `base64 -d FILE`
  * **Encode**: `base64 FILE`
* Base64 output often ends with **`=` padding** to reach a multiple of 4 characters.

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Base64" target="_blank" rel="noopener">Base64 — Wikipedia</a>
* <a href="https://www.gnu.org/software/coreutils/manual/html_node/base64-invocation.html" target="_blank" rel="noopener">GNU coreutils: `base64`</a>

## Solution

1. **Confirm the file is present**

   ```bash
   ls -l
   ```

   *Why?* Sanity check that `data.txt` exists and you’re in the right place.

![ls data.txt](/assets/images/bandit/level-10-to-11/file.jpg)

2. **(Optional) Peek at the data — looks Base64**

   ```bash
   head -c 80 data.txt
   ```

   *Why?* You’ll typically see A–Z, a–z, 0–9, `+`, `/`, and maybe `=` padding.

![sample](/assets/images/bandit/level-10-to-11/head.jpg)

3. **Decode the file with `base64 -d`**

   ```bash
   base64 -d data.txt
   ```

   *Why?* Decodes the Base64 text back to the original message containing the password.

![decode](/assets/images/bandit/level-10-to-11/succes.jpg)

4. **Copy the password** (no extra spaces/newlines).

5. **Log into the next level (bandit11)**

   ```bash
   exit
   ssh bandit11@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

## Password

> This is the password shown in my run; if yours differs, copy the one from your own terminal output.

```
dtR173fZKb0RRsDFSGsg2RWnpNVj3qRr
```

**Troubleshooting**

* `base64: invalid input` → File may have wrapped lines oddly; try `base64 --ignore-garbage -d data.txt`.
* Empty/garbled output? → Ensure you didn’t include shell prompt text when copying; re-run `base64 -d data.txt`.
* Still unsure it’s Base64? → `file data.txt` may show `ASCII text`; Base64 isn’t a “format”, just text—decoding is the test.

---

**Congrats 🎉** You decoded the Base64 message and can now play as **bandit11**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

