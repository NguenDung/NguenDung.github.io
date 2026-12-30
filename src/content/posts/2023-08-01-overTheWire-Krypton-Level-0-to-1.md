---
title: "OverTheWire Krypton — Level 0 → 1"
description: "A step by step tutorial for OverTheWire Krypton Level 0 → 1."
pubDate: "2023-09-02"
slug: "overTheWire-Krypton-Level-0-to-1"
category: "Crypto"
series: "krypton"
seriesOrder: 1
difficulty: "Beginner"
tags: ["overthewire", "crypto", "encoding", "ssh"]
officialUrl: "https://overthewire.org/wargames/krypton/krypton0.html"
comments: true
readingTime: 1
---

## Task

![Task placeholder](/assets/images/krypton/level-0-to-1/task.jpg)

The challenge text gives you a **Base64-encoded string**:

```
S1JZUFRPTklTR1JFQVQ=
```

Your job is to decode this to get the password for **krypton1**.

## A little bit of Theory

* **Base64** is not encryption, just an encoding scheme to represent binary data as ASCII.
* Its alphabet is `A–Z, a–z, 0–9, +, /` with `=` padding.
* On Linux/macOS, you can decode Base64 directly from the shell.

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Base64" target="_blank" rel="noopener">Base64 on Wikipedia</a>

## Solution

2. **Decode with base64**

   ```bash
   echo S1JZUFRPTklTR1JFQVQ= | base64 -d
   ```

   Output:

   ```
   KRYPTONISGREAT
   ```

   ![decode placeholder](/assets/images/krypton/level-0-to-1/decode.jpg)

3. **Log into the next level**

   ```bash
   ssh krypton1@krypton.labs.overthewire.org -p 2231
   # password: KRYPTONISGREAT
   ```

## Password

```
KRYPTONISGREAT
```

**Troubleshooting**

* **`invalid option`** → On macOS, use `base64 -D` instead of `-d`.
* **Output looks wrong** → Ensure you copied the string without extra spaces/newlines.
* **`Permission denied`** → Paste the decoded string exactly as password.

---

**Congrats 🎉** You solved **Krypton Level 0 → 1** by decoding a Base64 string — welcome to **krypton1**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

