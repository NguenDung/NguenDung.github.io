---
title: "OverTheWire Bandit — Level 17 → 18"
description: "A step by step tutorial for OverTheWire Bandit Level 17 → 18."
pubDate: "2023-05-08"
slug: "overTheWire-Bandit-Level-17-to-18"
category: "Linux"
series: "bandit"
seriesOrder: 18
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "ssh", "rsa"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit18.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit17** using the private key you obtained from Level 16 → 17.

```bash
ssh -i ./bandit17.key bandit17@bandit.labs.overthewire.org -p 2220
# auth: use the RSA private key from the previous level
```

> Why? Each Bandit level is a separate UNIX user. To solve 17 → 18, you must be the `bandit17` user.

## Task

![Task placeholder](/assets/images/bandit/level-17-to-18/task.jpg)

There are **two files** in your home directory: **`passwords.old`** and **`passwords.new`**.
The password for the next level is the **only line that exists in `passwords.new` but not in `passwords.old`**.

## How the Diff Tools Differ Under the Hood

At first glance `diff`, `grep`, and `comm` look interchangeable here. Under the hood they implement completely different algorithms, which matters as soon as files get unsorted, large, or full of special characters:

* **`diff` (line-order edit distance).** Standard `diff` computes a Longest Common Subsequence (Myers' algorithm) to turn file A into file B using the fewest insertions and deletions. When `passwords.new` keeps the exact same line order as `passwords.old` with one line replaced, `diff -u` prints a clean two-line hunk (`-old` / `+new`). If someone shuffled the lines first, `diff` would report almost the whole file as changed.
* **`grep -Fxv -f A B` (set difference via Aho-Corasick).** Because `-F` disables regular expressions (loading patterns from `passwords.old` into a fixed-string multi-pattern matcher) and `-x` requires a whole-line match, `grep` checks pure set membership regardless of line order. Skipping `-F` would let characters like `.`, `*`, `[`, or `$` in a password act as regex wildcards and silently corrupt the match.
* **`comm` (sorted two-pointer merge).** `comm` reads one line at a time from two streams and advances whichever line sorts lower—meaning both inputs *must* share the exact same sort order (`LC_ALL=C` is safest).

```text
diff -u A B            --> compares sequence order (Myers LCS; breaks if lines reordered)
grep -Fxv -f A B       --> set difference: {B} \ {A} (order-independent, regex-safe)
comm -13 <(sort A) ... --> two-pointer merge on sorted streams (fails silently if unsorted)
```

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/diff.1.html" target="_blank" rel="noopener">`diff` manual</a>
* <a href="https://man7.org/linux/man-pages/man1/grep.1.html" target="_blank" rel="noopener">`grep` manual</a>
* <a href="https://man7.org/linux/man-pages/man1/comm.1.html" target="_blank" rel="noopener">`comm` manual</a>

## Solution

1. **List files to confirm they exist**

   ```bash
   ls -l
   ```

   *Why?* Sanity check: both `passwords.old` and `passwords.new` should sit in `/home/bandit17`, and seeing their byte sizes right next to each other tells you roughly how similar they are.

   ![List files placeholder](/assets/images/bandit/level-17-to-18/ls.jpg)

2. **(Option A) Use `grep` to print the new unique line**

   ```bash
   grep -Fxv -f passwords.old passwords.new
   ```

   *Why?* `-F` treats every line in `passwords.old` as a literal string, `-x` anchors start-to-end so substrings don't false-match, `-v` inverts the match, and `-f` reads patterns from `passwords.old`. Whatever survives is the **only** line unique to `passwords.new`.

   ![grep placeholder](/assets/images/bandit/level-17-to-18/a.jpg)

3. **(Option B) Use `diff -u` and filter the `+` line**

   ```bash
   diff -u passwords.old passwords.new | grep '^+' | grep -v '+++ ' | cut -c2-
   ```

   *Why?* Unified diff prefixes added lines with `+` and file metadata with `+++ `. Stripping the header and slicing from column 2 (`cut -c2-`) leaves just the raw password. (Plain `diff passwords.old passwords.new` also works visually since the file only has one changed line!)

   ![diff placeholder](/assets/images/bandit/level-17-to-18/b.jpg)

4. **(Option C) Use `comm` (requires sorted input)**

   ```bash
   comm -13 <(sort passwords.old) <(sort passwords.new)
   ```

   *Why?* Bash process substitution `<(...)` feeds sorted streams into `comm`. In `comm`, column 1 holds lines unique to file 1, column 2 holds lines unique to file 2, and column 3 holds lines shared by both—so `-13` suppresses columns 1 and 3, leaving only lines unique to `passwords.new`.

   ![comm placeholder](/assets/images/bandit/level-17-to-18/c.jpg)

5. **(Option D) Single-pass `awk` hash set**

   If you ever compare huge multi-megabyte credential dumps where `grep -f` slows down or `sort` eats memory:

   ```bash
   awk 'NR==FNR{seen[$0]=1; next} !seen[$0]' passwords.old passwords.new
   ```

   `awk` hashes every line of the first file (`NR==FNR`) into an associative array, then prints lines from the second file not found in `seen`. Zero regex quirks, zero sorting needed.

6. **Copy the password** (no trailing spaces/newlines).

7. **Log into the next level (bandit18)**

   ```bash
   exit   # go back to your local shell
   ssh bandit18@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

## Password

> This is the password from my run; if yours differs, use the one your terminal printed.

```
x2gLTTjFwMOhQ8oWNbMN362QKxfRqGlO
```

## Troubleshooting & Locale Gotchas

* **Nothing prints?** → Make sure you didn’t swap file order. It must be **`-f passwords.old passwords.new`**—reversing them shows the *deleted* old line instead.
* **Multiple lines printed?** → Your files might contain duplicates or trailing spaces/`\r` characters. Normalize first:

  ```bash
  sed -e 's/[[:space:]]\+$//' passwords.old > old.norm
  sed -e 's/[[:space:]]\+$//' passwords.new > new.norm
  grep -Fxv -f old.norm new.norm
  ```
* **`comm` warns `file is not in sorted order`** → Remember both inputs must be **sorted** under the same locale. Prefix both `sort` and `comm` with `LC_ALL=C` (`LC_ALL=C comm -13 <(LC_ALL=C sort passwords.old) <(LC_ALL=C sort passwords.new)`) when dealing with mixed case or symbols across locales.
* **Clipboard issues** → Use the mouse to select and copy only the password line; avoid extra spaces.
* **Note from Bandit site**: If you already solved this level and see `Byebye!` when trying to log into `bandit18` right after, don't panic—that's the intentional twist of the next level (`18 → 19`). Keep going!

---

## Copy-paste quick run (one shot)

```bash
# Print the password (the line present in passwords.new but not in passwords.old)
grep -Fxv -f passwords.old passwords.new

# Then, from your local shell:
# ssh bandit18@bandit.labs.overthewire.org -p 2220
# (paste the line as the password when prompted)
```

## Why This Matters in Production

Diffing two snapshots to isolate a single added or modified entry is a bread-and-butter workflow on both sides of security. Incident responders run this exact pattern against baseline vs. live `/etc/passwd`, `authorized_keys`, or cron exports to spot persistence dropped by an intruder. Meanwhile, attackers run automated diffs across public Git commits, CI logs, and backup `.env` files looking for newly introduced secrets—which is why rotating a leaked credential means revoking the old secret completely rather than just overwriting it in a new commit.

---

**Congrats 🎉** You diffed the files and extracted the next password — welcome to **bandit18**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
