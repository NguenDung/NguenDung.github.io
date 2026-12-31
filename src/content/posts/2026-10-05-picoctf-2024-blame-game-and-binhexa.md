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
readingTime: 5
---

# picoCTF 2024 — Blame Game & Binhexa

Konmachi — **SuiiKawaii** desu!! ☄️🐧 Today we pair two crisp **picoCTF 2024** General Skills fundamentals: tracking rogue commit authorship with **`git blame`** (*Blame Game*) and automating **8-bit bitwise arithmetic plus hex conversion** over netcat (*Binhexa*). Both challenges teach habits you will lean on constantly in incident response, forensics, and binary exploitation.

![Suisei Linux](/assets/images/advice/linux.gif)

---

## 1. Challenge Context

1. **Blame Game:**
   > *"Someone's commits seems to be preventing the program from working. Who is it?"*
   You receive `challenge.zip` containing a local Git repository (`drop-in/`) and a broken Python file `message.py`. Instead of guessing who introduced the regression, you inspect Git's local commit object history to attribute the exact broken line.
2. **Binhexa:**
   > *"How well can you perform basic binary operations? Start searching for the flag here `nc titan.picoctf.net <PORT>`."*
   An interactive TCP service presents two 8-bit binary numbers (`Binary Number 1` and `Binary Number 2`), asks six binary/bitwise questions (`>>`, `<<`, `&`, `|`, `+`, `*`), and finishes by asking for the final result in hexadecimal without the `0x` prefix.

---

## 2. Part 1 — Blame Game: Git Forensics

### Mechanics: Why `git blame` Works Even After Edits
Git tracks every snapshot of a repository as content-addressed commit objects inside `.git/objects/`. Each commit records both a diff tree and metadata (`Author`, `AuthorDate`, `Committer`). Running `git blame <file>` maps every line currently in the working tree back to the exact commit hash and author string that last touched that line.

### Step-by-Step Inspection

Unpack the archive, test the broken script to see which line fails, then inspect both `git blame` and `git log`:

```bash
unzip challenge.zip
cd drop-in

python3 message.py
#   File "drop-in/message.py", line 3
#     print("...")
# SyntaxError: invalid syntax

git blame message.py
# 00000000 ( ... ) 1) ...
# a1b2c3d4 (picoCTF{...} 2024-03-11 19:21:04 +0000 3) <broken line>

# Cross-check full commit metadata and diff
git show a1b2c3d4
```

Look closely at the **Author** field on the offending commit—the flag sits directly inside the author name string (`picoCTF{...}`). You can also scan all commit authors across history at once with `git log --format="%h %an | %s"`.

---

## 3. Part 2 — Binhexa: Bitwise Operations & Width Gotchas

### Mechanics: Shifts, Masks, and Binary-to-Hex
In Binhexa, the server picks two 8-bit unsigned integers `a` and `b` and walks through six operations:

- **`>> 1` (right shift):** Moves all bits right by 1 (equivalent to integer division `// 2`), padding a leading `0`.
- **`<< 1` (left shift):** Moves all bits left by 1 (equivalent to `* 2`). On 8-bit numbers, watch whether the prompt specifies an 8-bit wrap (`& 0xFF`) or keeping all bits.
- **`&` (AND) and `|` (OR):** Computed bit-by-bit across aligned positions.
- **`+` and `*`:** Standard unsigned integer addition and multiplication, formatted back to base-2 (and finally base-16 without `0x`).

### Interactive Session Example

Connecting with `nc` looks like this:

```text
$ nc titan.picoctf.net 55555
Welcome to the Binary Challenge!
Your task is to perform the unique operations in the given order and find the final result in hexadecimal that yields the flag.

Binary Number 1: 01101101
Binary Number 2: 10010110

Question 1/6:
Operation 1: '<<'
Perform a left shift of Binary Number 1 by 1 bits.
Enter the binary result:
```

### Reusable Python Helper

Rather than doing 8-bit multiplication by hand under a timeout, run a clean Python helper in a second terminal pane (or wire it with `pwntools` if practicing automation):

```python
a_str = input("Binary Number 1: ").strip()
b_str = input("Binary Number 2: ").strip()

a = int(a_str, 2)
b = int(b_str, 2)

print(f"a >> 1 (8-bit) : {format(a >> 1, '08b')}")
print(f"b >> 1 (8-bit) : {format(b >> 1, '08b')}")
print(f"a << 1 (8-bit) : {format((a << 1) & 0xFF, '08b')}  | unmasked: {bin(a << 1)[2:]}")
print(f"b << 1 (8-bit) : {format((b << 1) & 0xFF, '08b')}  | unmasked: {bin(b << 1)[2:]}")
print(f"a & b          : {format(a & b, '08b')}")
print(f"a | b          : {format(a | b, '08b')}")
print(f"a + b          : {bin(a + b)[2:]}")
print(f"a * b          : {bin(a * b)[2:]}")
print(f"hex(a * b)     : {hex(a * b)[2:]}")
```

Pay attention to which operand each prompt names (the server randomizes whether it asks `Number 1` or `Number 2` for shifts, and which final binary result needs to be converted to hex).

---

## 4. Hardening & Real-World Takeaways

In real engineering teams, Git `user.name` and `user.email` are **unverified self-asserted strings**—anyone can configure `git config user.name "Tech Lead"` and push misleading history unless commit signatures are enforced. Harden sensitive repositories by requiring SSH or GPG commit verification alongside branch protection:

```bash
# Sign all local commits using an SSH signing key
git config --global gpg.format ssh
git config --global user.signingkey ~/.ssh/id_ed25519.pub
git config --global commit.gpgsign true
```

On the binary side, practicing `&`, `|`, `<<`, `>>`, and bitmasking (`& 0xFF`) builds instant muscle memory for reading network packet headers, file magic numbers, and disassembly bitflags later in Pwn and Reverse Engineering. Notice how the same operations map directly to real systems work: checking TCP flags (`flags & 0x02` for SYN), extracting nibbles from packed protocol bytes (`(byte >> 4) & 0x0F`), and converting raw memory dumps into readable hex strings. Whenever a timed interactive challenge tests mental math, wrapping those primitives in a tiny Python script eliminates transcription errors and lets you double-check bit widths before hitting Enter.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
