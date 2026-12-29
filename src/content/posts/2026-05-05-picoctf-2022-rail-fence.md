---
title: "picoCTF 2022 — Rail-Fence"
description: "Classical transposition cipher walkthrough for picoCTF 2022 Rail-Fence: reconstructing a 4-rail zigzag matrix in Python to recover the plaintext."
pubDate: "2026-05-30"
slug: "picoctf-2022-rail-fence"
category: "Crypto"
series: "picoctf"
seriesOrder: 37
difficulty: "Beginner"
tags: ["picoctf", "crypto", "classical-cipher", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — Rail-Fence

Halloo **SuiiKawaii** dessu!! Unlike substitution ciphers that change letters, **transposition ciphers** scramble letter positions! Let us untangle **picoCTF 2022 — Rail-Fence**.

![Suisei](/assets/images/picoctf/suisei-6.gif)

## Task

You download `message.txt` encrypted with a **4-rail Rail-Fence cipher**.

---

## A little bit of Theory

- Rail-Fence writes plaintext diagonally down and up across `R` rows ("rails"), then reads each row left-to-right.
- To decrypt cleanly in Python, simulate the zigzag path to mark which matrix coordinates are occupied, fill row-by-row with the ciphertext, then walk the zigzag again to read the plaintext!

---

## Solution

```python
def rail_fence_decrypt(ct, rails=4):
    n = len(ct)
    grid = [[None] * n for _ in range(rails)]
    r, step = 0, 1
    for c in range(n):
        grid[r][c] = "*"
        if r == 0: step = 1
        elif r == rails - 1: step = -1
        r += step
    idx = 0
    for row in range(rails):
        for col in range(n):
            if grid[row][col] == "*":
                grid[row][col] = ct[idx]
                idx += 1
    out, r, step = [], 0, 1
    for c in range(n):
        out.append(grid[r][c])
        if r == 0: step = 1
        elif r == rails - 1: step = -1
        r += step
    return "".join(out)

with open("message.txt") as f:
    print(rail_fence_decrypt(f.read().strip(), rails=4))
```

---

## Troubleshooting & Defense

- Pay attention to trailing spaces/newlines in `message.txt` — `.strip()` prevents rail-length drift.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
