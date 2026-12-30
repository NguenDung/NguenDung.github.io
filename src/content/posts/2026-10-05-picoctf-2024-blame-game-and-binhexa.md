---
title: "picoCTF 2024 — Blame Game & Binhexa"
description: "Hands-on walkthrough for picoCTF 2024 Blame Game (Git authorship forensics) and Binhexa (binary arithmetic, bitwise operations & hex conversion over netcat)."
pubDate: "2026-01-17"
slug: "picoctf-2024-blame-game-and-binhexa"
category: "Linux"
series: "picoctf"
seriesOrder: 19
difficulty: "Beginner"
tags: ["picoctf", "linux", "git", "networking", "encoding", "automation", "ssh"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 4
---

# picoCTF 2024 — Blame Game & Binhexa

Halloo **SuiiKawaii** dessu!! Here are two crisp **picoCTF 2024** General Skills fundamentals paired together: **`git blame` commit-author forensics** (*Blame Game*) and **fast binary/bitwise/hex arithmetic** (*Binhexa*)!

![Suisei Binary](/assets/images/binary/sui.gif)

## Task

1. **Blame Game:**
   > *"Someone's commits seems to be preventing the program from working. Who is it?"*
   Unpacking `challenge.zip` reveals a Git repo (`drop-in/`) with a broken Python script **`message.py`**.
2. **Binhexa:**
   > *"How well can you perform basic binary operations? Start searching for the flag here `nc titan.picoctf.net <PORT>`."*
   An interactive netcat quiz asking 6 bitwise/arithmetic questions on two 8-bit binary numbers (`<<`, `>>`, `&`, `|`, `+`, `*`) and a final hexadecimal conversion.

---

## A little bit of Theory

- **`git blame <file>`** annotates every single line of a file with the commit hash, **author name**, and timestamp of the last commit that modified that line — indispensable when triaging broken code or tracking down a rogue commit.
- **Bitwise operators** (`&` AND, `|` OR, `<<` left shift, `>>` right shift) and binary↔hex conversions are daily bread in Binary Exploitation, Reverse Engineering, and Cryptography. Python's `int("10110010", 2)`, `bin()`, and `hex()` evaluate them with zero mental-math mistakes!

---

## Solution

### Part A — Solving Blame Game (`git blame` / `git log`)

```bash
unzip challenge.zip
cd drop-in
python3 message.py
# SyntaxError: ... (broken line right inside message.py!)

git blame message.py | grep -i pico
# OR check commit authors directly:
git log --format="%h %an — %s" | grep -i pico
```

Right in the Git author metadata for the offending commit sits the flag: `picoCTF{@sk_th3_1nt3rn_...}`!

---

### Part B — Solving Binhexa with Python Interactive Helper

Connect to the instance with `nc titan.picoctf.net <PORT>` to read the two 8-bit binary numbers `a` and `b`, then let Python compute every operation cleanly in another terminal pane:

```python
# Replace with the two 8-bit binary numbers given by your nc session:
a = int("01101101", 2)
b = int("10010110", 2)

print("a >> 1 :", format(a >> 1, "08b"))
print("b << 1 :", format((b << 1) & 0xFF, "08b"))  # check if challenge masks to 8 bits
print("a & b  :", format(a & b, "08b"))
print("a | b  :", format(a | b, "08b"))
print("a + b  :", bin(a + b)[2:])
print("a * b  :", bin(a * b)[2:])
print("final hex:", hex(a * b)[2:])
```

Answer each of the 6 binary prompts and paste the final **hexadecimal** value (without `0x`) to receive the flag!

---

## Troubleshooting & Defense

- **Wrong bit-width on shifts?** Watch carefully whether Binhexa expects an 8-bit truncated shift (`& 0xFF` / leading zeros padded to 8 bits) — read the prompt's wording for each question.
- **Git hygiene tip:** In enterprise repositories, enforce **signed commits (GPG/SSH)** so commit author names (`user.name` / `user.email`) cannot be arbitrarily spoofed.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
