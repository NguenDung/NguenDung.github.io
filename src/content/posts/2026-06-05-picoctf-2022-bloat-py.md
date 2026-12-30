---
title: "picoCTF 2022 — Bloat.py"
description: "Python deobfuscation walkthrough for picoCTF 2022 Bloat.py: cleaning index-obfuscated string literals and bypassing the password check to decode flag.txt.enc."
pubDate: "2026-08-28"
slug: "picoctf-2022-bloat-py"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 49
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "xor", "automation", "docker"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — Bloat.py

Halloo **SuiiKawaii** dessu!! Obfuscated Python looks scary for about 10 seconds — until you let Python itself evaluate the strings! Welcome to **picoCTF 2022 — Bloat.py**.

![Suisei](/assets/images/binary/sui.gif)

## Task

Deobfuscate `bloat.flag.py` to decrypt `flag.txt.enc`.

---

## A little bit of Theory

- `bloat.flag.py` hides every string as slices of a giant alphabet variable `a`, e.g., `a[71]+a[64]+...`.
- Rather than decoding every expression manually, print the evaluated password check variable or inspect the exact `arg432()` decryption call.

---

## Solution

```python
# Read the exact password right out of the obfuscated expression:
# Look at arg133() -> print the target string expression instead of comparing!
```

In a local copy `deobf.py`, replace `if arg432 == a[71]+...:` with `print(a[71]+...)`, run `python3 deobf.py`, grab the password (`happychance`), and pass it to `bloat.flag.py` to print the flag!

---

## Troubleshooting & Defense

- When auditing obfuscated scripts in the wild, always isolate in a container/VM before executing any dynamic `print()` trick.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
