---
title: "OverTheWire Leviathan — Level 4 → 5"
description: "A step by step tutorial for OverTheWire Leviathan Level 4 → 5."
pubDate: "2023-12-11"
slug: "overTheWire-Leviathan-Level-4-to-5"
category: "Linux"
series: "leviathan"
seriesOrder: 5
difficulty: "Beginner"
tags: ["overthewire", "linux", "encoding", "reverse-engineering", "ssh"]
officialUrl: "https://overthewire.org/wargames/leviathan/leviathan5.html"
comments: true
readingTime: 5
---

---

## Login

Log in as **leviathan4** using the password from Level 3 → 4.

```bash
ssh leviathan4@leviathan.labs.overthewire.org -p 2223
# password: WG1egElCvO
```

> Why? Each Leviathan level is a different UNIX user. To solve 4 → 5, you must be `leviathan4`.

---

## Task

There’s something interesting in your home directory — find it and extract the password for **leviathan5**.

---

## A little bit of Theory

* **Bitstreams and 8-bit ASCII framing:** Standard printable ASCII characters live in `0x20`–`0x7E`, stored in memory and emitted on stdout as **8-bit octets** in **MSB-first** (big-endian bit) order. Each byte's top bit is `0`, followed by the 7-bit character code:

```
bitstream:  01101100  01100101  01110110  01101001  ...
hex:          0x6C      0x65      0x76      0x69
ASCII:         'l'       'e'       'v'       'i'
```

* **Recon inside hidden dot-directories:** On UNIX filesystems, any name starting with `.` is omitted by plain `ls` (a convention for user config files, not a security boundary). Running `ls -la` or `find . -maxdepth 2` surfaces hidden folders like `.trash/`.
* **Inspect before executing:** Before running an unfamiliar binary from a hidden folder, `file` checks its format (e.g., dynamically linked 32-bit/64-bit ELF vs. shell script), and `strings` / `ltrace` / `strace` let you preview what it prints or opens without guessing.
* **Perl `pack("B*", ...)` vs. `xxd -r -b`:**
  * `perl -0777 -pe 's/\s+//g; $_ = pack("B*", $_)'` slurps the whole stream (`-0777`), strips spaces/newlines so octet boundaries stay aligned, and interprets the bitstring in MSB-first order (`"B*"` uppercase—lowercase `"b*"` reverses bit order within each byte and produces gibberish).
  * `xxd -r -b` converts binary dumps back into raw bytes, but expects space- or newline-delimited 8-bit groups rather than an unbroken stream or arbitrary line wraps.

**Further reading:**

* <a href="https://perldoc.perl.org/perlrun" target="_blank" rel="noopener">Perl one-liners (`-pe`, `-0777`)</a>
* <a href="https://perldoc.perl.org/functions/pack" target="_blank" rel="noopener">Perl `pack` function (`B*` vs `b*`)</a>
* <a href="https://manpages.ubuntu.com/manpages/noble/en/man1/xxd.1.html" target="_blank" rel="noopener">xxd(1) — Ubuntu manpage</a>
* <a href="https://man7.org/linux/man-pages/man1/strings.1.html" target="_blank" rel="noopener">`strings(1)` — inspect printable ELF strings</a>


---

## Solution

1. **Explore the directory**

   ```bash
   ls -la
   find . -maxdepth 2 -type f -o -type d
   ```

   *Why?* Quick recon often reveals hidden folders. You should see **`.trash/`** with an executable `bin` inside.

   ![inspect](/assets/images/leviathan/level-4-to-5/inspect.jpg)

2. **Identify and run the binary**

   ```bash
   file .trash/bin
   ./.trash/bin
   ```

   *Why?* `file` confirms it’s an ELF; running it prints a long line of **0/1 bits**.

   ![run](/assets/images/leviathan/level-4-to-5/run.jpg)

3. **Decode binary → ASCII (Method A: Perl, recommended)**

   ```bash
   ./.trash/bin | perl -0777 -pe 's/\s+//g; $_ = pack("B*", $_)'
   ```

   *Why?* `-0777` slurps the entire stream, `s/\s+//g` strips whitespace/newlines, and `pack("B*", ...)` converts the bitstring directly to bytes → clean ASCII.

4. **Alternative: Decode with `xxd` (Method B)**

   ```bash
   ./.trash/bin | tr -cd '01' | sed 's/.\{8\}/& /g' | xxd -r -b
   ```

   *Why?* `xxd -r -b` needs **octets** separated by spaces/newlines. `tr` filters to `0/1`, `sed` inserts a space every 8 bits. This avoids “cannot seek backwards” errors.

5. **Grab the password**

   The decoded output is plain text:

   ```
   leviathan5: 0dyxT7F4QD
   ```

   *Why?* The program emits the next username and password encoded as bits; once decoded, it’s readable ASCII.

   ![decrypt](/assets/images/leviathan/level-4-to-5/decrypt.jpg)

---

## Password

```
0dyxT7F4QD
```

---

## Companion tools: Python fallback & static inspection

If a minimal container lacks `perl` or `xxd`, Python's standard library decodes an 8-bit stream in one line by slicing every 8 characters and converting base-2 integers to bytes:

```bash
./.trash/bin | python3 -c "import sys; b = ''.join(sys.stdin.read().split()); print(bytes(int(b[i:i+8], 2) for i in range(0, len(b), 8)).decode())"
```

You can also inspect `.trash/bin` without decoding its output manually first: `readelf -s .trash/bin` or `objdump -d -M intel .trash/bin` shows whether it opens `/etc/leviathan_pass/leviathan5` dynamically or loops over a static buffer in `.rodata` emitting `"0"`/`"1"` characters byte by byte.

---

## Security takeaway: encoding and obscurity are not protection

This level illustrates two common misconceptions in software and systems security:

1. **Encoding is not encryption:** Representing ASCII text as `0`/`1` bits, hexadecimal, or Base64 changes only the *representation*, not confidentiality. There is no secret key; anyone who recognizes 8-bit ASCII framing reverses the transform deterministically. True confidentiality requires authenticated encryption (such as AES-GCM or ChaCha20-Poly1305) with keys kept outside the binary and off untrusted hosts.
2. **Dot-directories are not access control:** Placing `bin` inside `.trash/` hides it from a casual `ls`, which is pure security by obscurity. UNIX enforces access through ownership and permission bits (`chmod 0700` on directories/files owned by the target user), not hidden filenames. Notice also that `.trash/bin` does not even need a SUID bit to leak data if the secret is baked into the binary or readable to `leviathan4`.

---

## Troubleshooting

* **No output?** Run `./.trash/bin` from the **leviathan4** home directory (or check `ls -la .trash` to verify execute permissions).
* **`xxd` complains or drops characters?** Make sure bits are grouped into clean 8-bit octets (`sed 's/.\{8\}/& /g'`) with all stray spaces/newlines stripped first via `tr -cd '01'`, or switch to the Perl / Python one-liner.
* **Garbled output in Perl?** Double-check uppercase `"B*"` (MSB-first) instead of lowercase `"b*"` (LSB-first), and ensure whitespace is stripped before calling `pack`.
* **Weird leading characters?** Use the Perl command that strips whitespace before `pack` so an extra newline does not shift every subsequent 8-bit slice.

---

## Copy-paste quick run

```bash
ssh leviathan4@leviathan.labs.overthewire.org -p 2223
# password: WG1egElCvO

cd ~
file .trash/bin

# Method A (Perl — recommended)
./.trash/bin | perl -0777 -pe 's/\s+//g; $_=pack("B*", $_)'
# → leviathan5: 0dyxT7F4QD

# Method B (xxd)
./.trash/bin | tr -cd '01' | sed 's/.\{8\}/& /g' | xxd -r -b
# → leviathan5: 0dyxT7F4QD

ssh leviathan5@leviathan.labs.overthewire.org -p 2223
# password: 0dyxT7F4QD
```

---

**Congrats 🎉** You recognized a **binary-to-ASCII** trick and extracted the next password. Onward to **leviathan5**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)


