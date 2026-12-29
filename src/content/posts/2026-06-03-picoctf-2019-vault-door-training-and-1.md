---
title: "picoCTF — Vault-Door Training & Vault-Door 1"
description: "Java reverse engineering walkthrough for picoCTF Vault-Door Training and Vault-Door 1: reconstructing a scrambled charAt() password check in Python."
pubDate: "2026-08-11"
slug: "picoctf-2019-vault-door-training-and-1"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 47
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "recon", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF — Vault-Door Training & Vault-Door 1

Halloo **SuiiKawaii** dessu!! Stepping into Java source analysis! **Vault-Door Training** & **Vault-Door 1** are great intros to parsing validation code automatically.

![Suisei](/assets/images/maze/suipad.gif)

## Task

Read `VaultDoorTraining.java` and `VaultDoor1.java` to recover the 32-character password accepted by `checkPassword()`.

---

## A little bit of Theory

- `VaultDoorTraining.java` checks `password.equals("...")` in plaintext.
- `VaultDoor1.java` scrambles 32 lines of `password.charAt(i) == 'c'` out of order — parsing them with a tiny regex script beats sorting 32 lines by hand!

---

## Solution

```python
import re

with open("VaultDoor1.java") as f:
    src = f.read()

pairs = re.findall(r"password\.charAt\((\d+)\)\s*==\s*'(.)'", src)
pairs.sort(key=lambda x: int(x[0]))
print("picoCTF{" + "".join(ch for _, ch in pairs) + "}")
```

---

## Troubleshooting & Defense

- Always automate repetitive character-index puzzles with regex + sort so you never miss index 17 vs 18!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
