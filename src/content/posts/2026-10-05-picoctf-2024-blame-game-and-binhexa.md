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

readingTime: 6
---

Unzipping an unfamiliar repository only to have `python3 message.py` die with a `SyntaxError` on line 3 is a familiar Tuesday morning—and the fastest fix rarely starts with editing the file blindly. You interrogate the commit graph to see who broke it and why. Pair that instinct with switching terminals into a live `nc` drill that quizzes you on 8-bit shifts and hexadecimal grouping under a clock, and you have the two General Skills challenges from **picoCTF 2024**: **Blame Game** and **Binhexa**.

![Suisei Linux](/assets/images/picoctf/suisei-4.gif)

---

## Challenge Briefs

- **Blame Game:** *"Someone's commits seems to be preventing the program from working. Who is it?"* Extracting `challenge.zip` drops a `drop-in/` repository containing a broken `message.py`. Your job is tracing the exact commit metadata that introduced the syntax fault.
- **Binhexa:** *"How well can you perform basic binary operations? Start searching for the flag here `nc titan.picoctf.net <PORT>`."* An interactive TCP service hands out two 8-bit binary strings (`Binary Number 1` and `Binary Number 2`), asks six sequential operations across `>>`, `<<`, `&`, `|`, `+`, and `*`, and closes by asking for one final result in hexadecimal without the `0x` prefix.

---

## Blame Game: Walking `.git/objects` & Commit Attribution

Every snapshot inside a Git repository is stored as a content-addressed, zlib-compressed object under `.git/objects/` (or bundled inside `.pack` / `.idx` packfiles). Commits point to parent commits, a root directory tree, and file blobs:

```text
HEAD ──> Commit (<sha1>) ──> Tree ──> Blob (message.py)
            ├── tree <tree_sha>
            ├── parent <prev_sha>
            ├── author <name> <email> <timestamp>
            └── committer <name> <email> <timestamp>
```

When `python3 message.py` fails on a specific line, `git blame` walks parent pointers backward until it finds the commit that last touched that line—and `git cat-file` or `git show` exposes the raw header fields stored inside the commit object itself:

```bash
unzip challenge.zip
cd drop-in

python3 message.py
#   File "drop-in/message.py", line 3
#     print("...")
# SyntaxError: invalid syntax

git blame message.py
# a1b2c3d4 (picoCTF{...} 2024-03-11 19:21:04 +0000 3) <broken line>

# Inspect the raw commit object (author vs committer, parent SHA, message)
git cat-file -p a1b2c3d4
git show a1b2c3d4

# Sweep all branches/refs in case the bad commit sits off HEAD
git log --all --format="%h | author:%an <%ae> | committer:%cn | %s"
```

In Blame Game, the flag lives inside the **Author** (`%an`) field on that offending commit. Three practical details matter whenever you apply this same workflow during real repository forensics:
1. **Author vs. Committer & Epoch Timestamps:** `%an` records who originally authored the diff, whereas `%cn` records who applied, rebased, or cherry-picked it onto the target branch. Inside `git cat-file -p <sha>`, both lines also store raw Unix epoch timestamps plus timezone offsets (for example `1710184864 +0000`), letting incident responders correlate suspicious commits directly against shell history, VPN logins, or CI runner logs.
2. **Hidden or rewritten history:** If a faulty edit was overwritten later or pushed to an unmerged branch, `git blame HEAD` misses it. Passing `git blame -w` ignores whitespace-only masking commits, `git log -S "<snippet>"` pinpoints when a specific string entered or left the codebase, and `git reflog` or `git fsck --unreachable` recovers dangling commits after `git commit --amend` or `git reset`.

---

## Binhexa: Bit Widths, Shifts & Nibble Conversion

Connecting with netcat launches an interactive prompt:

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

Doing bit math by hand under a socket timeout invites off-by-one slips, especially around three register-width rules:

```text
8-bit left shift (a = 10010110 = 0x96):
  Full precision : 1 0010 1100  (9 bits = 0x12C)
  8-bit masked   :   0010 1100  (& 0xFF = 0x2C)

Nibble grouping to hex (0110 1101):
  [0110] = 6   [1101] = 13 ('d')  ──> 6d (no "0x" prefix)
```

- **Random operand selection:** The server randomizes whether each question operates on `Binary Number 1` or `Binary Number 2`, and which of the six answers must be re-entered in hexadecimal at the end.
- **Unsigned width, overflow & signedness traps:** Shifting `10010110 << 1` mathematically produces 9 bits (`100101100`), whereas an 8-bit unsigned register (`& 0xFF`) drops the carry bit (`00101100`). Similarly, `a + b` can reach 9 bits (`<= 510`) and `a * b` can reach 16 bits (`255 * 255 = 65025`, `0xFE01`). Watch out for signedness too: in Python, integers have arbitrary width and are non-negative here, so `a >> 1` acts as a clean unsigned logical right shift (`0` enters bit 7). In C or Java, however, shifting a signed `int8_t` with bit 7 set (`10010110`, `-106` in two's complement) triggers an arithmetic right shift that sign-extends `1`s across the upper bits!
- **Explicit radix parsing & hex formatting:** Always parse strings with `int(val, 2)` rather than retyping literals (leading zeroes like `01101101` raise a `SyntaxError` in Python 3). For hex submission, group bits in fours from right to left (`0000..1111` -> `0..f`) and strip any `0x` prefix.

Keep a Python scratchpad open in a split pane to compute every candidate operation cleanly in one shot:

```python
a = int(input("Binary Number 1: ").strip(), 2)
b = int(input("Binary Number 2: ").strip(), 2)

print(f"a >> 1 (8-bit) : {a >> 1:08b} | hex: {a >> 1:x}")
print(f"b >> 1 (8-bit) : {b >> 1:08b} | hex: {b >> 1:x}")
print(f"a << 1 (8-bit) : {(a << 1) & 0xFF:08b} | full: {bin(a << 1)[2:]} | hex: {a << 1:x}")
print(f"b << 1 (8-bit) : {(b << 1) & 0xFF:08b} | full: {bin(b << 1)[2:]} | hex: {b << 1:x}")
print(f"a & b          : {a & b:08b} | hex: {a & b:x}")
print(f"a | b          : {a | b:08b} | hex: {a | b:x}")
print(f"a + b          : {bin(a + b)[2:]} (hex: {a + b:x})")
print(f"a * b          : {bin(a * b)[2:]} (hex: {a * b:x})")
```

---

## Commit Spoofing Defense & Bitmask Fluency

In production repositories, **Git's `user.name` and `user.email` headers are unverified plain text**. Anyone with local config access can run `git config user.name "Release Automation"` and push commits attributed to another engineer or CI bot. Defend production branches by signing commits cryptographically with SSH or GPG keys and enforcing signature verification on protected branches:

```bash
# Enable SSH-based commit signing globally
git config --global gpg.format ssh
git config --global user.signingkey ~/.ssh/id_ed25519.pub
git config --global commit.gpgsign true

# Audit commit signatures during code review or incident response
git log --show-signature -n 5
```

And the exact bitwise habits from Binhexa show up daily in infrastructure debugging and protocol triage: filtering TCP control flags in `tshark` (`tcp.flags & 0x02` isolates SYN packets, while `tcp.flags & 0x14` checks RST+ACK), masking POSIX file modes (`stat -c '%a'`), reading x86 `EFLAGS` bits in `gdb`, and computing CIDR subnet boundaries (`ip & mask`). Fast, script-verified terminal triage turns both repository forensics and raw bit manipulation into reliable muscle memory rather than error-prone manual math.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/behemoth/sui.gif)
