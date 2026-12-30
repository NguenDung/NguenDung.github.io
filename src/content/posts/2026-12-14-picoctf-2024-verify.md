---
title: "picoCTF 2024 — Verify"
description: "Linux CLI & Forensics walkthrough for picoCTF 2024 Verify: matching SHA-256 cryptographic checksums across hundreds of files and running the OpenSSL decryption helper."
pubDate: "2025-10-27"
slug: "picoctf-2024-verify"
category: "Linux"
series: "picoctf"
seriesOrder: 8
difficulty: "Beginner"
tags: ["picoctf", "linux", "bash-cli", "prng-hashing", "forensics", "automation", "aes"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2024 — Verify

Halloo **SuiiKawaii** dessu!! Wrapping up this batch of **picoCTF 2024** write-ups with **Verify** — a practical Linux & cryptographic integrity challenge where shell automation saves you from checking 300+ files by hand!

![Suisei Verify](/assets/images/picoctf/suisei-9.gif)

## Task

> *"People keep trying to trick my players with imitation flags. I want to make sure they get the real thing! I'm going to provide the SHA-256 hash and a decrypt script to help you know that my flags are legitimate."*

Inside the workspace (`drop-in/`), you find:
- **`checksum.txt`** — the SHA-256 digest of the genuine encrypted flag file.
- **`decrypt.sh`** — a small shell script wrapping `openssl enc -d -aes-256-cbc`.
- **`files/`** — a directory packed with hundreds of randomly named encrypted files.

---

## A little bit of Theory

A **cryptographic hash function** like **SHA-256** maps any file of arbitrary size to a unique 64-character hexadecimal fingerprint:
- Even flipping **one single bit** in a file completely changes its SHA-256 digest (the *avalanche effect*).
- In incident response, software supply-chain verification, and CTF forensics, `sha256sum` lets you pinpoint an exact file across thousands of decoys in milliseconds.

---

## Solution

### 1. Inspect the workspace and target hash

```bash
ls -la
cat checksum.txt
# e.g. 0009025a3492... (64-hex SHA-256 digest)
```

Also inspect `decrypt.sh` before executing it — **always read scripts before running them**:

```bash
cat decrypt.sh
```

You'll see it simply checks that the argument is a regular file and runs `openssl enc -d -aes-256-cbc` with the challenge password.

### 2. Locate the matching file in one command

Pipe `sha256sum` across every file in `files/` directly into `grep` using command substitution:

```bash
sha256sum files/* | grep "$(cat checksum.txt)"
# 0009025a3492...  files/00011a60
```

Instant match out of 300+ decoys!

### 3. Decrypt the verified file

Pass the exact matched filename to `./decrypt.sh`:

```bash
./decrypt.sh files/00011a60
# picoCTF{trust_but_verify_...}
```

Or chain discovery + decryption into one clean Bash one-liner:

```bash
target=$(sha256sum files/* | grep -F "$(cat checksum.txt)" | awk '{print $2}')
./decrypt.sh "$target"
```

---

## Troubleshooting & Defense

- **Running `challenge.zip` locally instead of over SSH?** Check if `decrypt.sh` references a hardcoded path like `/home/ctf-player/drop-in/$1`; if so, adjust it to `"$1"` or run from the unpacked `home/ctf-player/drop-in/` directory.
- **Line endings in `checksum.txt`?** If `grep` returns nothing, trim trailing spaces/newlines with `tr -d '\r\n'` before matching.
- **Real-world habit:** Always verify `SHA256SUMS` (and GPG signatures when provided) after downloading Linux ISOs, security tools, or release binaries!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
