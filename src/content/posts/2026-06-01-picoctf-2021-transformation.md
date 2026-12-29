---
title: "picoCTF 2021 — Transformation"
description: "Reverse engineering walkthrough for picoCTF 2021 Transformation: inverting a UTF-16 two-byte bit-packing Python one-liner."
pubDate: "2026-07-30"
slug: "picoctf-2021-transformation"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 45
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "encoding", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2021 — Transformation

Halloo **SuiiKawaii** dessu!! A super clean Python bit-packing puzzle! **picoCTF 2021 — Transformation** packs 2 ASCII bytes into every single Unicode character.

![Suisei](/assets/images/re/sui.gif)

## Task

You are given `enc` (containing CJK-looking Unicode characters) and the encoding expression:
`"".join([chr((ord(flag[i]) << 8) + ord(flag[i + 1])) for i in range(0, len(flag), 2)])`.

---

## A little bit of Theory

- Shifting byte 1 left by 8 bits (`<< 8`) and adding byte 2 creates a 16-bit integer `0xAABB`.
- Reversing it is literally high byte `val >> 8` and low byte `val & 0xFF` (or `s.encode("utf-16-be")`!).

---

## Solution

```python
with open("enc", encoding="utf-8") as f:
    enc = f.read().strip()

flag = "".join(chr(ord(c) >> 8) + chr(ord(c) & 0xFF) for c in enc)
print(flag)
# Or simply: print(enc.encode("utf-16-be").decode("ascii"))
```

---

## Troubleshooting & Defense

- Whenever a CTF file has weird Chinese/CJK characters (`灩捯䍔䙻...`), test `encode("utf-16-be")` immediately — it is almost always 2-byte ASCII packing!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
