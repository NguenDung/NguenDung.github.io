---
title: "picoCTF 2021 — Keygenme-py"
description: "Reverse engineering walkthrough for picoCTF 2021 Keygenme-py: auditing Python SHA-256 license validation logic to reconstruct the dynamic key segment."
pubDate: "2026-08-05"
slug: "picoctf-2021-keygenme-py"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 46
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "prng-hashing", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2021 — Keygenme-py

Halloo **SuiiKawaii** dessu!! Classic keygen reversing in pure Python! **picoCTF 2021 — Keygenme-py** checks your license key against specific hex indices of a SHA-256 digest.

![Suisei](/assets/images/utumno/sui.gif)

## Task

Inspect `keygenme-trial.py` and find the valid full license key (which is the flag itself).

---

## A little bit of Theory

- Reading `check_key()` reveals the flag is split into `key_part_static1_trial` + 8 dynamic characters + `key_part_static2_trial`.
- Each dynamic character is checked directly against `hashlib.sha256(bUsername_trial).hexdigest()[idx]` for indices `[4, 5, 3, 6, 2, 7, 1, 8]`!

---

## Solution

```python
import hashlib

username = b"MORTON"  # check username_trial inside keygenme-trial.py
static1 = "picoCTF{1n_7h3_|<3y_of_"
static2 = "}"

digest = hashlib.sha256(username).hexdigest()
order = [4, 5, 3, 6, 2, 7, 1, 8]
dynamic = "".join(digest[i] for i in order)
print(static1 + dynamic + static2)
```

---

## Troubleshooting & Defense

- Always read the exact `username_trial` string from your downloaded copy of `keygenme-trial.py` — different instances may use different usernames!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
