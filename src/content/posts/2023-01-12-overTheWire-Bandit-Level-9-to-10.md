---
title: "OverTheWire Bandit — Level 9 → 10"
description: "A step by step tutorial for OverTheWire Bandit Level 9 → 10."
pubDate: "2023-04-08"
slug: "overTheWire-Bandit-Level-9-to-10"
category: "Linux"
series: "bandit"
seriesOrder: 10
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit10.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit9** using the password you just obtained from Level 8 → 9.

```bash
ssh bandit9@bandit.labs.overthewire.org -p 2220
# password: 4CKMh1JI91bUIZZPXDqGanal4xvAg0JM
```

> Why? Each Bandit level is a separate UNIX user. To solve 9 → 10, you must be the `bandit9` user.

## Task

![Task](/assets/images/bandit/level-9-to-10/task.jpg)

The password for the next level is stored in **`data.txt`** and appears as a **human-readable string preceded by several `=` characters**.

## A little bit of Theory

Running `cat` on a binary file is a fast way to wreck your terminal session. Raw bytes like `0x1b` (`ESC`) can trigger VT100/ANSI escape sequences that garble your prompt, switch character sets, or spam BEL (`0x07`) chimes. Instead, you want a scanner that walks the raw byte stream and keeps only printable runs.

* **`strings`** acts as a sliding-window byte filter over any file (ELF binary, firmware dump, or mixed blob like `data.txt`):
  * By default, GNU `strings` outputs contiguous sequences of **4 or more** printable ASCII bytes (`0x20`–`0x7e` plus `0x09` tab) ended by a non-printable byte (`0x00` or binary noise). You can change that threshold with `-n <len>`.
  * On structured ELF binaries, some builds default to scanning only initialized data sections (`.rodata`, `.data`); passing `-a` forces a full-file scan, though unstructured files already get scanned end-to-end.
  * Show byte offsets with `-t x` (hex) or `-t d` (decimal) to see where a string lives inside the file.
* **`grep`** filters lines by pattern:
  * Extended regex `-E '={3,}'` matches any line containing at least three consecutive `=` characters.
* **Why the `=` anchor matters:** Printable ASCII (`0x20`–`0x7e`) covers 95 out of 256 possible byte values (~37%). Across tens of kilobytes of random binary noise, four printable bytes appear next to each other purely by chance all the time. Filtering for `={3,}` drops all that statistical chaff immediately.

```text
data.txt byte stream:
  [0x9f 0x00 0xc3 0x1b ...] ──▶ skipped (non-printable)
  [0x3d 0x3d 0x3d 0x20 0x46 0x47 ...] ──▶ emitted: "=== FGUW..." ──▶ matched by grep
  [0x00 0x88 0xfe ...] ──▶ resets window
```

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/strings.1.html" target="_blank" rel="noopener">`strings` manual</a>
* <a href="https://man7.org/linux/man-pages/man1/grep.1.html" target="_blank" rel="noopener">`grep` manual</a>
* <a href="https://ryanstutorials.net/linuxtutorial/piping.php" target="_blank" rel="noopener">Piping and Redirection</a>

## Solution

1. **Confirm the file is present**

   ```bash
   ls -l
   ```

   *Why?* Sanity check that `data.txt` exists, isn't empty, and is readable by `bandit9`. If you run `file data.txt` here, you'll see `data` rather than `ASCII text`, confirming binary bytes are mixed in.

![ls data.txt](/assets/images/bandit/level-9-to-10/file.jpg)

2. **Extract printable strings and look for `===`**

   ```bash
   strings data.txt | grep -E '={3,}'
   # or, slightly stricter to capture the token after the equals:
   strings data.txt | grep -E '={3,}[A-Za-z0-9+/=]{8,}'
   ```

   *Why?* `strings` strips control bytes and splits printable runs onto separate lines; `grep` pins down the handful of lines marked with multiple equals signs. Note that if there's a space between `===` and the password, the first command catches it while the stricter regex expects no space—start broad, tighten only if needed.

![strings + grep](/assets/images/bandit/level-9-to-10/succes.jpg)

3. **(Optional) Show offsets**

   ```bash
   strings -t x data.txt | grep -E '={3,}'
   ```

   *Why?* Printing hex offsets tells you whether the readable chunks sit near the header, scattered through the middle, or appended to the tail of the file—handy later when inspecting firmware blobs or patched binaries.

4. **Copy the password** (no extra spaces/newlines).

5. **Log into the next level (bandit10)**

   ```bash
   exit
   ssh bandit10@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

## Alternative Approach & Pitfalls

If `strings` isn't installed in a minimal container or embedded BusyBox shell, `grep` itself can scan binary streams with `-a` (`--text`) alongside `-oE` to extract just the matching run:

```bash
grep -a -E '={3,}' data.txt
```

Or strip non-printable bytes manually with `tr -cd '[:print:]\n' < data.txt | grep '==='`, though without newlines in the binary blob everything collapses onto one giant line—which is exactly why `strings` emits a newline at every non-printable boundary.

Two real-world `strings` traps to keep in mind:
* **UTF-16LE blind spot:** Windows/PE binaries and `.NET` assemblies store wide strings as two bytes per character (`'A' 0x00 'B' 0x00`). Default `strings` stops at the `0x00` and prints nothing; pass `-e l` (little-endian 16-bit) when hunting strings in Windows executables.
* **Locale interference:** Under UTF-8 locales, certain byte sequences get treated differently by text tools. Running `LC_ALL=C` locks byte-by-byte ASCII behavior.

## Password

> This is the password shown in my run; if yours differs, copy the one from your own terminal output.

```
FGUW5ilLVJrxX9kMYMmlN4MgbpfMiqey
```

**Troubleshooting**

* Too much output from `strings`? → Add the filter: `grep -E '={3,}'`.
* Still nothing? → Try the looser `grep '==='` (regex flavors differ slightly).
* Odd characters? → Force C locale: `LC_ALL=C strings data.txt | grep '==='`.
* Messed up your terminal by accidentally running `cat data.txt`? → Type `reset` and press Enter to reinitialize the tty state.

## Hardening Note: Secrets Left in Binaries

Running `strings` is almost always the first 10 seconds of triage on an unfamiliar binary, Android APK, firmware image, or core dump. Compiling C or Go source into machine code does **not** encrypt string literals—constants sit right inside `.rodata` in plaintext.

In production builds:
* Never bake API keys, internal staging URLs, or signing secrets into compiled binaries or mobile apps. Inject them at runtime from a secret manager or issue short-lived tokens.
* Run `strip --strip-unneeded` on release binaries if you want to drop internal symbol names (though `.rodata` literals remain visible).
* Zero sensitive memory buffers with `explicit_bzero()` before freeing them so secrets never survive in crash core dumps (`gcore`) or swap.

---

**Congrats 🎉** You carved the hidden text out of a binary and can now play as **bandit10**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
