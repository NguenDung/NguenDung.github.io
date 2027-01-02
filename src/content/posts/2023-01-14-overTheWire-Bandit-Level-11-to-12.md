---
title: "OverTheWire Bandit — Level 11 → 12"
description: "A step by step tutorial for OverTheWire Bandit Level 11 → 12."
pubDate: "2023-04-14"
slug: "overTheWire-Bandit-Level-11-to-12"
category: "Linux"
series: "bandit"
seriesOrder: 12
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "encoding", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit12.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit11** using the password you just obtained from Level 10 → 11.

```bash
ssh bandit11@bandit.labs.overthewire.org -p 2220
# password: dtR173fZKb0RRsDFSGsg2RWnpNVj3qRr
```

> Why? Each Bandit level is a separate UNIX user. To solve 11 → 12, you must be the `bandit11` user.

## Task

![Task](/assets/images/bandit/level-11-to-12/task.jpg)

The password for the next level is stored in **`data.txt`**, where all letters (a–z, A–Z) have been rotated by **13** positions (**ROT13**).

## A little bit of Theory: Modular Arithmetic & Involution

ROT13 is a specific case of the Caesar shift cipher over the 26-letter Latin alphabet. If we assign `A = 0, B = 1, ..., Z = 25`, encrypting letter index $x$ is simply:

$$E_{13}(x) = (x + 13) \bmod 26$$

What makes `13` special is that $13 + 13 = 26 \equiv 0 \pmod{26}$. That makes ROT13 a mathematical **involution**—applying the exact same function twice brings every letter right back to its starting position:

```text
Plaintext:  A B C D E F G H I J K L M   N O P Q R S T U V W X Y Z
            ↕ ↕ ↕ ↕ ↕ ↕ ↕ ↕ ↕ ↕ ↕ ↕ ↕   ↕ ↕ ↕ ↕ ↕ ↕ ↕ ↕ ↕ ↕ ↕ ↕ ↕
ROT13:      N O P Q R S T U V W X Y Z   A B C D E F G H I J K L M
```

Digits (`0–9`), spaces, and punctuation are left untouched—notice why that matters for Bandit passwords, which mix upper/lowercase letters with digits. Only the letters rotate; the numbers stay intact.

On Linux, **`tr`** (translate) is built for fast character mapping. Under the hood, `tr` doesn't spin up a regex engine or buffer lines—it compiles `SET1` and `SET2` into a flat 256-byte lookup table once at startup, then streams `stdin` to `stdout` at near memory-bandwidth speed:

```bash
tr 'A-Za-z' 'N-ZA-Mn-za-m'
```

`A-Z` expands to 26 characters, `a-z` to 26 more (52 total). `N-ZA-M` supplies the rotated uppercase half (`N..Z` then `A..M`), and `n-za-m` supplies the rotated lowercase half.

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/ROT13" target="_blank" rel="noopener">ROT13 (Wikipedia)</a>
* <a href="https://man7.org/linux/man-pages/man1/tr.1.html" target="_blank" rel="noopener">`tr` manual</a>

## Walkthrough

1. **Check the file is present**

   ```bash
   ls -l
   ```

   *Why?* Confirms `data.txt` exists in `/home/bandit11` and checks its size before reading.

![ls data.txt](/assets/images/bandit/level-11-to-12/file.jpg)

2. **Decode with `tr`**

   ```bash
   cat data.txt | tr 'A-Za-z' 'N-ZA-Mn-za-m'
   ```

   *Why?* Streams `data.txt` through the 52-character rotation table, flipping both uppercase and lowercase letters back by 13 positions while leaving digits and spaces untouched. (You can also skip `cat` and redirect stdin directly: `tr 'A-Za-z' 'N-ZA-Mn-za-m' < data.txt`.)

![rot13 decode](/assets/images/bandit/level-11-to-12/succes.jpg)

3. **Copy the password** (no trailing spaces/newlines).

4. **Log into the next level (bandit12)**

   ```bash
   exit
   ssh bandit12@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

## Python Alternative, `sed`, & Locale Gotchas

Python's standard library actually ships a built-in `rot_13` text codec, handy when you're already writing a quick script:

```bash
python3 -c "import codecs; print(codecs.decode(open('data.txt').read(), 'rot_13'), end='')"
```

On POSIX systems without GNU `tr` quirks, `sed` also has a built-in transliteration command (`y/src/dst/`), though it's noticeably noisier to type because `sed` doesn't expand character ranges like `A-Z`—you have to spell out all 52 letters explicitly. That's the exact reason `tr` stays the go-to CLI hammer for single-character substitutions.

If you didn't know the shift was 13 ahead of time—say you found an unfamiliar rotated string during a CTF or forensic triage—you wouldn't even need to guess. Because Caesar ciphers only have 25 non-trivial shifts, a three-line Python loop prints every candidate rotation in under a millisecond, and English words like `the` or `password` jump right off the screen. Even better, letter frequencies in English (`E`, `T`, `A`, `O`, `I`, `N` dominating) survive monoalphabetic rotation completely intact, just shifted along the alphabet wheel.

If you stick with `tr`, watch out for two classic traps:
* **Collation order (`LC_COLLATE`):** GNU `tr` treats `[A-Z]` and `A-Z` in ASCII order by default in most modern Linux distros, **but** certain BSD/SysV `tr` builds and strict POSIX locales sort `A-Z` according to dictionary collation (`aAbBcC...`), which scrambles the mapping silently. Prefixing `LC_ALL=C tr ...` guarantees exact ASCII code-point ranges (`0x41–0x5a` and `0x61–0x7a`).
* **Missing quotes:** Always wrap both ranges in single quotes. Leaving them unquoted isn't usually fatal for `A-Za-z`, unless someone writes `[A-Z]`—brackets are shell globs, and if a single-letter file happens to exist in your directory, bash expands `[A-Z]` into filenames before `tr` ever runs.

## Password

> This is the password shown in my run; if yours differs, copy the one from your own terminal output.

```
7x16WNeHIi5YkIhWsfFIqoognUTyj9Q4
```

**Troubleshooting**

* Garbled output? → Ensure you used **single quotes** and didn't swap or mistype the two character sets (each side must expand to 52 characters).
* Some `tr` versions prefer two separate calls:

  ```bash
  cat data.txt | tr 'A-Z' 'N-ZA-M' | tr 'a-z' 'n-za-m'
  ```

* Nothing prints? → Verify `data.txt` isn't empty and you're in `/home/bandit11`.

## Real-World Takeaway

ROT13 is a joke/spoiler cipher (Usenet used it to hide punchlines), yet weak substitution and single-byte obfuscation show up constantly in the wild:
* Legacy apps and poorly written CTF services sometimes "encrypt" cookies or internal IDs with custom alphabet swaps or single-byte XOR keys.
* Malware droppers routinely ROT/XOR strings or C2 URLs to dodge naive static signature scans.

From a cryptanalysis standpoint, **every** Caesar shift has a keyspace of just 25 non-trivial shifts—brute-force takes microseconds—and general monoalphabetic substitutions preserve letter frequencies, word lengths, and punctuation intact. Notice how `data.txt` doesn't even hide spaces or word boundaries: an attacker doesn't need to know the cipher at all to spot where the 32-character password token sits on the line. If data needs confidentiality in production, use vetted modern cryptography (AES-GCM, ChaCha20-Poly1305) rather than custom character transforms or reversible obfuscation.

---

**Congrats 🎉** You decoded the ROT13 text and can now play as **bandit12**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/automation/sui.gif)
