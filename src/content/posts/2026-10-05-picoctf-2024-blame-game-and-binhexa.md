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
readingTime: 6
---

# picoCTF 2024 — Blame Game & Binhexa

Two terminal habits separate slow manual guesswork from fast triage: knowing how to interrogate Git's internal object history when code breaks, and performing bit-width-aware arithmetic without transcription slips. **picoCTF 2024** packages both skills into two compact General Skills tasks—**Blame Game** (Git authorship forensics) and **Binhexa** (8-bit bitwise operations and hex conversion over netcat).

![Suisei Linux](/assets/images/picoctf/suisei-4.gif)

---

## Two Practical Foundations at a Glance

1. **Blame Game:**
   > *"Someone's commits seems to be preventing the program from working. Who is it?"*
   Unpacking `challenge.zip` drops you into a local repository (`drop-in/`) containing a broken `message.py`. Rather than guessing which line regressed or reading diffs blindly, you query Git's commit metadata to attribute the exact broken edit.
2. **Binhexa:**
   > *"How well can you perform basic binary operations? Start searching for the flag here `nc titan.picoctf.net <PORT>`."*
   An interactive TCP service supplies two 8-bit binary values (`Binary Number 1` and `Binary Number 2`), asks six operations across `>>`, `<<`, `&`, `|`, `+`, and `*`, and closes by requesting one final value in hexadecimal without the `0x` prefix.

---

## Blame Game: Inside `.git/objects` & Line Attribution

Git stores every tracked snapshot as content-addressed zlib-compressed objects inside `.git/objects/`, linked from commits down to directory trees and file blobs:

```text
HEAD ──> Commit (<sha1>) ──> Tree ──> Blob (message.py)
            ├── Author: <name> <email> <timestamp>
            ├── Committer: ...
            └── Parent: <prev_sha1>
```

Running `git blame <file>` walks backward along commit parents and annotates each line in the current working tree with the shortest commit SHA, author name, timestamp, and line number that last modified it.

Unzip the archive, trigger the error to identify the failing line, and inspect both `git blame` and the full commit object:

```bash
unzip challenge.zip
cd drop-in

python3 message.py
#   File "drop-in/message.py", line 3
#     print("...")
# SyntaxError: invalid syntax

git blame message.py
# a1b2c3d4 (picoCTF{...} 2024-03-11 19:21:04 +0000 3) <broken line>

# Inspect the full commit metadata and patch
git show a1b2c3d4
# Or list all authors across repo history in one pass:
git log --all --format="%h %an <%ae> | %s"
```

In this challenge, the flag sits directly inside the **Author** (`%an`) field of the offending commit. Checking `git log --all` also catches commits on detached branches or later reverted edits that `git blame` on `HEAD` might no longer display.

---

## Binhexa: Bit Widths, Shifts & Base-16 Grouping

Connecting to the netcat endpoint starts an interactive drill:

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

Three subtle details cause most mistakes under a timeout:
- **Operand swapping:** The server randomizes whether each question targets `Binary Number 1` or `Binary Number 2`, and which of the six results must be converted to hexadecimal at the end.
- **8-bit truncation vs. full precision on `<<`:** Shifting `10010110 << 1` mathematically produces `100101100` (9 bits), whereas an 8-bit register wraps it to `00101100` (`& 0xFF`). Read the wording carefully (`8-bit` padding vs. full binary) and keep both representations visible in your helper.
- **Leading zeros and `0x` prefixes:** Hex conversion groups 4 bits per nibble (`0000..1111` → `0..f`). Strip `0x` before submitting.

Run a small local helper in a second terminal pane so you never miscalculate an 8-bit product by hand:

```python
a = int(input("Binary Number 1: ").strip(), 2)
b = int(input("Binary Number 2: ").strip(), 2)

print(f"a >> 1 (8-bit) : {a >> 1:08b}")
print(f"b >> 1 (8-bit) : {b >> 1:08b}")
print(f"a << 1 (8-bit) : {(a << 1) & 0xFF:08b} | full: {bin(a << 1)[2:]}")
print(f"b << 1 (8-bit) : {(b << 1) & 0xFF:08b} | full: {bin(b << 1)[2:]}")
print(f"a & b          : {a & b:08b}")
print(f"a | b          : {a | b:08b}")
print(f"a + b          : {bin(a + b)[2:]}  (hex: {a + b:x})")
print(f"a * b          : {bin(a * b)[2:]}  (hex: {a * b:x})")
```

---

## Supply-Chain Spoofing & Defensive Engineering

In real repositories, **Git `user.name` and `user.email` are completely unverified, self-asserted strings**. Anyone with push access—or an attacker modifying a local `.git/config` before opening a PR—can set `git config user.name "Release Bot"` and attribute malicious changes to a teammate. Harden production repositories by requiring cryptographic commit signatures and enforcing branch protection checks:

```bash
# Configure SSH-based commit signing globally
git config --global gpg.format ssh
git config --global user.signingkey ~/.ssh/id_ed25519.pub
git config --global commit.gpgsign true

# Verify signatures during incident response or code review
git log --show-signature -n 5
```

Meanwhile, fluency with `&`, `|`, `<<`, `>>`, and bitmasking (`& 0xFF`) transfers directly to systems and network debugging: extracting TCP control flags in `tshark` (`tcp.flags & 0x02` for SYN), decoding packed permission bits (`chmod` octal modes), and reading flag registers during crash analysis. Pairing clean CLI inspection with short, verifiable Python scripts eliminates manual transcription bugs across both domains.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/behemoth/sui.gif)
