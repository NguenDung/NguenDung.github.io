---
title: "picoCTF 2022 — PW Crack 1 → 5"
description: "Python scripting & hash auditing series for picoCTF 2022 PW Crack 1 through 5: progressing from plaintext checks to MD5 dictionary lookup against dictionary.txt."
pubDate: "2026-12-02"
slug: "picoctf-2022-pw-crack-1-to-5"
category: "Linux"
series: "picoctf"
seriesOrder: 62
difficulty: "Beginner"
tags: ["picoctf", "linux", "prng-hashing", "automation", "xor"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — PW Crack 1 → 5

Halloo **SuiiKawaii** dessu!! A super smooth 5-level Python progression: **PW Crack 1 → 5** ramps from hardcoded passwords up to an unsalted MD5 hash lookup!

![Suisei](/assets/images/behemoth/sui.gif)

## Task

Decrypt `level1.flag.txt.enc` through `level5.flag.txt.enc` using each level's Python checker (`level1.py` .. `level5.py`) and `dictionary.txt`.

---

## A little bit of Theory

- **Levels 1–2:** Plaintext / hex-char password directly in Python source.
- **Levels 3–4:** Small list `pos_pw_list` checked against `levelX.hash.bin` (raw 16-byte MD5 digest).
- **Level 5:** 65,536 candidates in `dictionary.txt` checked against `level5.hash.bin` — an unsalted MD5 loop finishes in `< 0.1s`!

---

## Solution

```python
import hashlib

target_hash = open("level5.hash.bin", "rb").read()
with open("dictionary.txt") as f:
    for word in f:
        w = word.strip()
        if hashlib.md5(w.encode()).digest() == target_hash:
            print("Matched password:", w)
            break
```

---

## Troubleshooting & Defense

- Notice why unsalted MD5 is completely broken for password storage: checking 65,536 candidates in pure Python takes ~50 milliseconds!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
