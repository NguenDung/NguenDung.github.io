---
title: "picoCTF 2022 — Big Zip & First Find"
description: "Linux filesystem search walkthrough for Big Zip and First Find: hunting inside thousands of nested directories with find and grep -rn."
pubDate: "2026-12-07"
slug: "picoctf-2022-big-zip-and-first-find"
category: "Linux"
series: "picoctf"
seriesOrder: 63
difficulty: "Beginner"
tags: ["picoctf", "linux", "bash-cli", "recon"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — Big Zip & First Find

Halloo **SuiiKawaii** dessu!! Never click through 1,000 nested folders in a file manager! **Big Zip** and **First Find** prove why `find` + `grep -rn` are essential.

![Suisei](/assets/images/picoctf/suisei-5.gif)

## Task

1. **Big Zip:** Unpack `big-zip-files.zip` (hundreds of nested text files) and locate the flag.
2. **First Find:** Unpack `files.zip` and locate `uber-secret.txt`.

---

## A little bit of Theory

- `grep -rn "picoCTF{" ./big-zip-files` searches every file recursively and prints file path + line number.
- `find ./files -type f -name "uber-secret.txt"` locates a filename anywhere in a directory tree instantaneously.

---

## Solution

```bash
# 1. Big Zip
unzip -q big-zip-files.zip
grep -rn "picoCTF{" big-zip-files/

# 2. First Find
unzip -q files.zip
find files/ -name "uber-secret.txt" -exec cat {} +
```

---

## Troubleshooting & Defense

- Pass `-q` (*quiet*) to `unzip` when unpacking giant archives so terminal output doesn't scroll for 30 seconds!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
