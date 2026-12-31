---
title: "OverTheWire Bandit — Level 12 → 13"
description: "A step by step tutorial for OverTheWire Bandit Level 12 → 13."
pubDate: "2023-04-19"
slug: "overTheWire-Bandit-Level-12-to-13"
category: "Linux"
series: "bandit"
seriesOrder: 13
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "encoding", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit13.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit12** using the password you just obtained from Level 11 → 12.

```bash
ssh bandit12@bandit.labs.overthewire.org -p 2220
# password: 7x16WNeHIi5YkIhWsfFIqoognUTyj9Q4
```

> Why? Each Bandit level is a different UNIX user. To solve 12 → 13 you must be logged in as `bandit12`.

## Task

![Task](/assets/images/bandit/level-12-to-13/task.jpg)

The password for the next level is in **`data.txt`**, which is a **hexdump of a file** that has been **compressed multiple times**. Recreate the original binary and keep unpacking until you reach readable text.

## Theory: Magic Bytes & Layered Containers

Filename extensions on Linux are just a social convention—most tools don't trust them, and neither should you. Under the hood, every binary container announces its format through **magic bytes** at fixed byte offsets, which `file` reads via `libmagic`:

| Format | Magic Signature | What It Actually Does |
| :--- | :--- | :--- |
| `gzip` | `1f 8b 08` at offset `0` | Compresses a single stream (DEFLATE) |
| `bzip2` | `42 5a 68` (`BZh`) at offset `0` | Compresses a single stream (Burrows–Wheeler) |
| `tar` | `75 73 74 61 72` (`ustar`) at offset `257` | Bundles files/metadata into 512-byte blocks **without** compression |

Understanding why `tar` exists alongside `gzip`/`bzip2` clears up a lot of Linux confusion: `gzip` and `bzip2` only compress one byte stream, so `tar` packs files and permissions together first, and `gzip` or `bzip2` wraps the resulting `.tar` stream afterward.

Before any decompression happens, we have to turn the text hexdump back into raw bytes with `xxd -r`:
* A standard `xxd` line has three columns: `[offset:] [hex bytes] [ASCII preview]`.
* **`xxd -r`** reads the offset and middle hex columns and ignores the right-hand ASCII preview (a useful detail if you ever hand-patch a hex dump—editing the ASCII column alone does nothing).
* **Work in a private `/tmp` dir (`mktemp -d`):** Home directories in Bandit are read-only, and creating a named directory like `/tmp/work` on a shared multi-user box risks collisions with other players. `mktemp -d` creates an isolated `0700` directory.

```text
data.txt (hex text) ──[xxd -r]──▶ raw bytes ──▶ [file -b check]
                                                  ├─ gzip  ──▶ gunzip
                                                  ├─ bzip2 ──▶ bunzip2
                                                  ├─ tar   ──▶ tar xf
                                                  └─ ASCII ──▶ cat password
```

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Hex_dump" target="_blank" rel="noopener">Hex dump (Wikipedia)</a>
* <a href="https://manpages.debian.org/xxd/xxd.1.en.html" target="_blank" rel="noopener">`xxd` manual (Debian manpages)</a>
* <a href="https://manpages.debian.org/file/file.1.en.html" target="_blank" rel="noopener">`file` manual (Debian manpages)</a>
* <a href="https://manpages.debian.org/gzip/gzip.1.en.html" target="_blank" rel="noopener">`gzip` / `gunzip` (Debian manpages)</a>
* <a href="https://manpages.debian.org/bzip2/bzip2.1.en.html" target="_blank" rel="noopener">`bzip2` / `bunzip2` (Debian manpages)</a>
* <a href="https://manpages.debian.org/tar/tar.1.en.html" target="_blank" rel="noopener">`tar` (Debian manpages)</a>

## Solution

### Way A — Step-by-step (transparent)

1. **Create a temp workspace & copy the data**

   ```bash
   WORKDIR=$(mktemp -d)
   cp ~/data.txt "$WORKDIR"/
   cd "$WORKDIR"
   ls -l
   ```

   *Why?* `mktemp -d` generates a unique directory under `/tmp` owned exclusively by `bandit12` (`drwx------`), keeping your intermediate artifacts private and isolated from other players.

![copy to tmp](/assets/images/bandit/level-12-to-13/copy.jpg)

2. **Rebuild the first binary from the hexdump**

   ```bash
   xxd -r data.txt data
   file data
   ```

   *Why?* `xxd -r` converts the hex pairs back into raw binary bytes. Running `file data` immediately inspects the first magic header—typically `gzip compressed data`—so you never have to guess which unpacker comes first.

![xxd reverse](/assets/images/bandit/level-12-to-13/xxd.jpg)

3. **Peel layers, guided by `file`**

   Run `file data`, apply the correct tool, rename the output back to `data`, and repeat:

   ```bash
   # If it's gzip-compressed:
   mv data data.gz && gunzip -f data.gz

   # If it's bzip2-compressed:
   mv data data.bz2 && bzip2 -df data.bz2

   # If it's a tar archive (containing one file):
   mkdir t && tar xf data -C t && rm -f data && set -- t/* && mv "$1" data && rmdir t

   # Check again:
   file data
   ```

   *Why?* `gunzip` and `bzip2 -d` check for `.gz` / `.bz2` suffixes before overwriting in place (otherwise they refuse with `unknown suffix -- ignored`). Alternatively, `zcat data > next` and `bzcat data > next` decompress directly from stdin/stdout without needing `mv` renames at all.

4. **Read the plaintext**

   ```bash
   cat data
   ```

   *Why?* Once `file` reports `ASCII text`, every compression and archive wrapper is gone and only the password line remains. (Clean up afterward with `rm -rf "$WORKDIR"` before logging out.)

5. **Copy the password** (no extra spaces/newlines).

6. **Log into the next level (bandit13)**

   ```bash
   exit
   ssh bandit13@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

---

### Way B — Quick one-liner loop (“instant noodles”)

> Paste this; it auto-detects and unwraps each layer until text appears:

```bash
WORKDIR=$(mktemp -d) && cp ~/data.txt "$WORKDIR"/ && cd "$WORKDIR"
xxd -r data.txt data
while :; do
  t=$(file -b data)
  case "$t" in
    *gzip*)  mv data data.gz;  gunzip -f data.gz ;;
    *bzip2*) mv data data.bz2; bzip2 -df data.bz2 ;;
    *tar*)   mv data data.tar; tar xf data.tar; rm -f data.tar; set -- *; mv "$1" data ;;
    *ASCII*|*text*) echo "==> Password:"; cat data; break ;;
    *) echo "Unknown type: $t"; break ;;
  esac
done
```

*Why?* `file -b` outputs the brief description without the filename prefix, making pattern matching clean inside a `case` block while keeping a single predictable filename (`data`) across every iteration.

![final password](/assets/images/bandit/level-12-to-13/succes.jpg)

## Password

> This is the password I got in my run; if yours is different, copy the one shown in your terminal.

```
FO5dwFsc0cbaIiH0h8J2eUks2vdTDwAn
```

## Troubleshooting

* **`gzip: not in gzip format` / `bzip2: data integrity error`**
  You used the wrong tool for this layer. Always `file data` first to identify the format.
* **`tar: This does not look like a tar archive`**
  Same story—wrong tool or wrong step. Re-check with `file`.
* **Multiple files after `tar xf`**
  Use `ls -lt` to spot the newest file, then `mv <that-file> data` and continue the loop.
* **Lost track of filenames**
  Keep renaming the current working file back to `data` after each step. It makes the loop (and your brain) much happier.

## Defender's View: Archive Bombs & `/tmp` Hygiene

Automating nested decompression is fun in a wargame, but in production services it introduces two classic failure modes:
* **Decompression bombs & Zip Slip:** If a backend blindly unpacks user-uploaded archives in a loop without bounding recursion depth, total extracted bytes, and output paths, a 10 KB nested gzip/zip bomb can exhaust disk or RAM in seconds—and `tar` entries containing `../` paths (or symlinks pointing outside the extraction folder) can overwrite arbitrary files.
* **Predictable `/tmp` paths:** `/tmp` has mode `1777` (world-writable with the sticky bit). Creating fixed names like `/tmp/bandit12` on a multi-user host lets another local user pre-create symlinks or inspect files before permissions are tightened. Always allocate temp space via `mktemp -d` (`0700`) and remove it on exit.

---

**Congrats 🎉** You reconstructed a binary from a hexdump and peeled off multiple compression layers—on to **bandit13**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
