---
title: "picoCTF 2022 — Lookey Here"
description: "Log analysis warm-up for picoCTF 2022 Lookey Here: rapidly scanning a large text artifact with grep regex patterns."
pubDate: "2026-03-31"
slug: "picoctf-2022-lookey-here"
category: "Forensics"
series: "picoctf"
seriesOrder: 29
difficulty: "Beginner"
tags: ["picoctf", "forensics", "linux", "bash-cli"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — Lookey Here

Halloo **SuiiKawaii** dessu!! Sometimes attackers hide needles in giant log haystacks — **picoCTF 2022 — Lookey Here** is a fast `grep` reflex check!

![Suisei](/assets/images/picoctf/suisei-9.gif)

## Task

You download `anthem.flag.txt`, a large text file hiding a single flag line somewhere in the middle.

---

## A little bit of Theory

- `grep -nE` searches megabytes of text in milliseconds using regular expressions and prints exact line numbers (`-n`).
- Always add `-i` (case-insensitive) when unsure about capitalization.

---

## Solution

```bash
grep -niE "picoctf\{[^}]+\}" anthem.flag.txt
# 1234:... picoCTF{gr3p_15_@w3s0m3_...}
```

---

## Troubleshooting & Defense

- When scanning entire directories of logs in Blue Team CTFs, use `grep -rnI "picoCTF{" .` (`-I` skips binary files cleanly).

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
