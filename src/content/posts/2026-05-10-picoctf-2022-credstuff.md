---
title: "picoCTF 2022 — Credstuff"
description: "Linux & Crypto triage walkthrough for picoCTF 2022 Credstuff: cross-indexing username/password line numbers with grep & sed and decoding ROT13."
pubDate: "2026-07-07"
slug: "picoctf-2022-credstuff"
category: "Crypto"
series: "picoctf"
seriesOrder: 42
difficulty: "Beginner"
tags: ["picoctf", "crypto", "linux", "bash-cli", "classical-cipher"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — Credstuff

Halloo **SuiiKawaii** dessu!! A neat Blue Team credential-leak puzzle: **picoCTF 2022 — Credstuff** pairs `usernames.txt` and `passwords.txt` line-by-line!

![Suisei](/assets/images/markdown/suii.gif)

## Task

Find the password belonging to user **`cultiris`** across two parallel 500-line text files and decode it.

---

## A little bit of Theory

- `grep -n "^cultiris$" usernames.txt` prints the exact 1-based line number `N`.
- `sed -n "<N>p" passwords.txt` grabs that exact line without writing a loop.

---

## Solution

```bash
tar xf leak.tar && cd leak
line=$(grep -n "^cultiris$" usernames.txt | cut -d: -f1)
sed -n "${line}p" passwords.txt | tr "A-Za-z" "N-ZA-Mn-za-m"
```

---

## Troubleshooting & Defense

- Alternatively, `paste usernames.txt passwords.txt | grep "^cultiris"` merges both files side-by-side in one pipeline!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
