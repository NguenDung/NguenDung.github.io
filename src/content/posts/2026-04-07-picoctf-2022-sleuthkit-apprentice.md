---
title: "picoCTF 2022 — Sleuthkit Apprentice"
description: "Disk forensics walkthrough for picoCTF 2022 Sleuthkit Apprentice: navigating ext4 partitions with mmls, fls, and icat to recover a flag from a disk image."
pubDate: "2026-03-16"
slug: "picoctf-2022-sleuthkit-apprentice"
category: "Forensics"
series: "picoctf"
seriesOrder: 27
difficulty: "Intermediate"
tags: ["picoctf", "forensics", "disk-memory", "linux", "bash-cli"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — Sleuthkit Apprentice

Halloo **SuiiKawaii** dessu!! Leveling up from *Sleuthkit Intro*! In **picoCTF 2022 — Sleuthkit Apprentice**, we walk a full Linux filesystem inside a raw `.img` file using `mmls`, `fls`, and `icat`!

![Suisei](/assets/images/picoctf/suisei-7.gif)

## Task

Download `disk.flag.img.gz`, locate the flag file stored inside the Linux root partition, and extract its contents cleanly.

---

## A little bit of Theory

- The Sleuth Kit workflow for raw disk images has 3 clean commands:
  1. `mmls disk.img` → find the partition **Start** sector offset.
  2. `fls -r -o <start> disk.img` → recursively list all files, directories, and **inode numbers** (including deleted entries!).
  3. `icat -o <start> disk.img <inode>` → dump the exact file bytes by inode.

---

## Solution

### 1. Decompress and inspect partitions

```bash
gunzip disk.flag.img.gz
mmls disk.flag.img
# Note the Start sector of the main Linux (0x83) partition (e.g. 360448)
```

### 2. Search for flag files with `fls`

```bash
fls -r -o 360448 disk.flag.img | grep -i flag
# r/r 2371: root/my_folder/flag.uni.txt
```

### 3. Extract file contents via `icat`

```bash
icat -o 360448 disk.flag.img 2371
# picoCTF{by73_5urf3r_...}
```

---

## Troubleshooting & Defense

- Watch for deleted entries (`*` marker in `fls`) — pick the live `flag.uni.txt` inode or inspect both!
- Using `fls`/`icat` keeps evidence strictly read-only without mounting the disk.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
