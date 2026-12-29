---
title: "picoCTF — Crackme-py & Patchme.py"
description: "Python reverse engineering walkthrough for Crackme-py and Patchme.py: reading ROT47 and XOR string routines directly without guessing passwords."
pubDate: "2026-08-18"
slug: "picoctf-2021-crackme-py-and-patchme-py"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 48
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "xor", "encoding"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF — Crackme-py & Patchme.py

Halloo **SuiiKawaii** dessu!! When you have full source code, you control execution! Let us knock out **Crackme-py** and **Patchme.py** together.

![Suisei](/assets/images/narnia/sui.gif)

## Task

1. **Crackme-py:** `crackme.py` contains an unused `decode_secret(bezos_cc_secret)` function.
2. **Patchme.py:** `patchme.flag.py` asks for a password before XOR-decrypting `flag.txt.enc`.

---

## A little bit of Theory

- In Python scripts, dead functions or password gates can be inspected directly or bypassed locally by invoking the decryption helper directly on the ciphertext artifact.

---

## Solution

### 1. Crackme-py
Call `decode_secret(bezos_cc_secret)` directly in Python:

```bash
python3 -c 'import crackme; crackme.decode_secret(crackme.bezos_cc_secret)'
```

### 2. Patchme.py
Read the concatenated password string inside `level_1_pw_check()` (e.g., `"ak98" + "-=90" + ...`) or print `str_xor(flag_enc.decode(), "utilitarian")` directly in Python!

---

## Troubleshooting & Defense

- Importing a challenge module in Python (`import crackme`) may execute top-level code — inspect the bottom of the script first so nothing unexpected runs.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
