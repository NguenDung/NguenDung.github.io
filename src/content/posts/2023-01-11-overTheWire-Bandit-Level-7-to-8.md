---
title: "OverTheWire Bandit — Level 7 → 8"
description: "A step by step tutorial for OverTheWire Bandit Level 7 → 8."
pubDate: "2023-04-02"
slug: "overTheWire-Bandit-Level-7-to-8"
category: "Linux"
series: "bandit"
seriesOrder: 8
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit8.html"
comments: true
readingTime: 4
---

## Login

Log in as **bandit7** using the password you just obtained from Level 6 → 7.

```bash
ssh bandit7@bandit.labs.overthewire.org -p 2220
# password: morbNTDkSW6jIlUc0ymOdMaLnOlFVAaj
```

> Why? Each Bandit level is a separate UNIX user. To solve 7 → 8, you must be the `bandit7` user.

## Task

![Task](/assets/images/bandit/level-7-to-8/task.jpg)

The password for the next level is stored in the file **`data.txt`** and is on the **same line** as the word **`millionth`**.

## How `grep` and `awk` chew through flat files

`data.txt` here is roughly 4 MB of dictionary-word + random-token pairs—way too big to eyeball with `less`, yet tiny for stream-oriented UNIX text tools.

GNU **`grep`** is fast on multi-megabyte files because it does not run a full regex finite automaton byte-by-byte when scanning for a fixed literal like `millionth`. Instead, it reads large blocks into a buffer, runs **Boyer-Moore-style** byte skipping to jump straight past non-matching chunks, and only scans backward/forward for newline boundaries when a hit occurs. Setting `LC_ALL=C` (or passing `-F` for fixed strings) makes it even faster by skipping UTF-8 locale decoding.

Three details make your extraction clean instead of brittle:

* **Word boundaries (`-w` / `\b`)**: Searching for `millionth` bare could accidentally match substrings inside longer words (`submillionth` or `millionths`). `grep -w` wraps the pattern in word-boundary checks so only standalone tokens match.
* **Line buffering & stdout**: By default, `grep` prints the entire matching line to `stdout`, which is why pairing it with `awk` or `cut` (or letting `awk` do the match directly) strips out the label before you copy.
* **Delimiter handling (`awk` vs `cut`)**: `cut -d' ' -f2` splits on **one literal space character** (`0x20`). If a file uses tabs (`\t`) or multiple spaces for alignment, `cut` shifts columns or prints nothing. In **`awk`**, the default field separator (`FS=" "`) triggers a special mode that trims leading whitespace and collapses any run of spaces or tabs into a single delimiter:

```text
Line: "millionth\t<password>"  (or multiple spaces)
  ├── cut -d' ' -f2  ──► no literal ' ' found ──► prints whole line / wrong field!
  └── awk '{print $2}' ──► splits on any spaces/tabs ──► prints <password> cleanly
```

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/grep.1.html" target="_blank" rel="noopener">`grep` command manual</a>
* <a href="https://www.google.com/search?q=grep+basics" target="_blank" rel="noopener">Search: grep basics</a>

## Solution

1. **Verify the file is present**

   ```bash
   ls -l
   ```

   *Why?* Sanity check—confirms `data.txt` exists in `/home/bandit7`, is readable, and shows its ~4 MB size so you know not to `cat` it blindly to your screen.

![ls data.txt](/assets/images/bandit/level-7-to-8/file.jpg)

2. **Search for the keyword**

   ```bash
   grep -nw 'millionth' data.txt
   ```

   *Why?* `-n` prints the matching line number (useful if you need context around it later with `sed -n`), and `-w` enforces a whole-word match so substrings don't pollute the output.

3. **(Optional) Extract only the password**

   ```bash
   awk '/\bmillionth\b/ {print $2}' data.txt
   # or:
   grep -w 'millionth' data.txt | cut -d' ' -f2
   ```

   *Why?* Isolates just the second whitespace-delimited column—ready to copy without dragging `millionth` or stray tabs along. Note that `\b` in `awk` works in GNU `awk` (`gawk`, standard on Debian/Ubuntu); in strict POSIX `awk` you'd write `/^millionth[ \t]/` or `$1 == "millionth" {print $2}`. Even better, `$1 == "millionth"` avoids regex parsing entirely and matches the exact first column.

![extract password](/assets/images/bandit/level-7-to-8/succes.jpg)

4. **Copy the password** (no extra spaces/newlines).

5. **Log into the next level (bandit8)**

   ```bash
   exit
   ssh bandit8@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

### Alternative: single-pass extraction with `sed`

If you want one tool with zero pipes and zero GNU-specific `\b` assumptions, `sed` can match and strip the prefix in a single pass:

```bash
sed -n 's/^millionth[[:space:]]\+//p' data.txt
```

Here `-n` suppresses normal output, `s/...//` strips `millionth` plus any spaces/tabs, and the trailing `p` flag prints only the line where that substitution succeeded. (Adding `q` after `p`—`{p;q}`—even stops reading the file the instant the first match is found.)

## Defender's view: plaintext secrets on disk

This level mirrors the very first thing an attacker—or a secret-scanning tool like `gitleaks` or `trufflehog`—does after landing on a host: fast keyword sweeps (`grep -rnE "password|secret|token|apikey" /etc /opt /var/www`). When credentials live as key-value lines in flat text files, file size does not slow anyone down; `grep` chews through hundreds of megabytes per second.

From a hardening standpoint:
* Never store service passwords or API tokens in world-readable config dumps or unrotated `.env` files.
* Lock credential files to `0600` owned strictly by the service account that consumes them, and prefer short-lived tokens or a dedicated secrets manager over static plaintext pairs.

## Password

> This is the password shown in my run; if yours differs, copy the one from your own terminal output.

```
dfwvzFQi4mU0wfNbFOe9RoWskMLg7eEc
```

**Troubleshooting**

* `grep: data.txt: No such file or directory` → Check `pwd`; you should be in `/home/bandit7`.
* Multiple matches? → Use `-w` to match the whole word, or check exact column equality in `awk '$1 == "millionth" {print $2}' data.txt`.
* Output formatting odd? → If `cut` prints the whole line (tabs instead of spaces), switch to `awk` as shown to isolate the second field cleanly.

---

**Congrats 🎉** You plucked the right line out of a huge file and can now play as **bandit8**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
