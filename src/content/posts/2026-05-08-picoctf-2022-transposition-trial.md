---
title: "picoCTF 2022 — Transposition Trial"
description: "Block transposition walkthrough for picoCTF 2022 Transposition Trial: spotting a 3-character cyclic block shift and reversing it cleanly in Python."
pubDate: "2026-06-20"
slug: "picoctf-2022-transposition-trial"
category: "Crypto"
series: "picoctf"
seriesOrder: 40
difficulty: "Beginner"
tags: ["picoctf", "crypto", "classical-cipher", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — Transposition Trial

Halloo **SuiiKawaii** dessu!! Look at the first 6 characters of `message.txt` in **picoCTF 2022 — Transposition Trial**: `"heTfl "` — wait, `"The fl"`!!

![Suisei](/assets/images/picoctf/suisei-9.gif)

## Task

Unscramble `message.txt`, where every 3-character block had its letters rotated.

---

## A little bit of Theory

- Every 3-char chunk `(c0, c1, c2)` was rotated left by 1 (`(c1, c2, c0)`), turning `"The"` into `"heT"` and `" fl"` into `"fl "`.
- Reversing each 3-char block via `block[2] + block[:2]` restores the entire plaintext instantly!

---

## Solution

```python
with open("message.txt") as f:
    ct = f.read()

pt = "".join(ct[i+2] + ct[i:i+2] for i in range(0, len(ct) - 2, 3))
print(pt)
```

---

## Troubleshooting & Defense

- Whenever readable English words look slightly scrambled in fixed 3- or 4-byte groups, suspect a simple block transposition!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
