---
title: "picoCTF 2022 — Sleuthkit Intro"
description: "Disk forensics walkthrough for picoCTF 2022 Sleuthkit Intro: decompressing a raw disk image and reading its partition table sector length with mmls."
pubDate: "2025-11-17"
slug: "picoctf-2022-sleuthkit-intro"
category: "Forensics"
series: "picoctf"
seriesOrder: 11
difficulty: "Beginner"
tags: ["picoctf", "forensics", "linux", "bash-cli", "networking", "disk-memory"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — Sleuthkit Intro

Halloo **SuiiKawaii** dessu!! Ever wondered how incident responders inspect raw hard-drive dumps without booting them? **picoCTF 2022 — Sleuthkit Intro** introduces **The Sleuth Kit (TSK)** and `mmls`!

![Suisei Disk](/assets/images/homelab/Suiw.gif)

## Task

> *"Download the disk image and use `mmls` on it to find the size of the Linux partition. Connect to the remote checker service to check your answer and get the flag."*

You download a compressed disk image **`disk.img.gz`** and receive a `nc <host> <port>` checker endpoint.

---

## A little bit of Theory

**The Sleuth Kit (TSK)** is an open-source digital forensics suite for examining disk volumes and filesystems safely (read-only!):
- **`mmls`** (*Media Management List*) parses the MBR / GPT partition table of a raw disk image and prints each partition's starting sector, ending sector, **length in sectors**, and partition type (`Linux (0x83)`, `NTFS`, etc.).
- Working on raw `.img` files with TSK tools ensures you never accidentally modify evidence timestamps or mount untrusted filesystems.

---

## Solution

### 1. Decompress the disk image

```bash
gunzip disk.img.gz
file disk.img
# disk.img: DOS/MBR boot sector; partition 1 : ID=0x83, active, start-CHS ..., sectors 202752
```

### 2. Inspect the partition layout with `mmls`

Install Sleuth Kit if needed (`sudo apt install sleuthkit`), then run `mmls`:

```bash
mmls disk.img
# DOS Partition Table
# Offset Sector: 0
# Units are in 512-byte sectors
#
#       Slot      Start        End          Length       Description
# 000:  Meta      0000000000   0000000000   0000000001   Primary Table (#0)
# 001:  -------   0000000001   0000002047   0000002047   Unallocated
# 002:  000:000   0000002048   0000204799   0000202752   Linux (0x83)
```

Look at the **`Length`** column for slot `002` (`Linux (0x83)`): **`202752`** sectors!

### 3. Submit the partition size to the verification service

```bash
nc saturn.picoctf.net <PORT>
# What is the size of the Linux partition in the given disk image?
# Length in sectors: 202752
# Great work!
# picoCTF{mm15_f7w!}
```

---

## Troubleshooting & Defense

- **Don't have `mmls` installed?** Even `fdisk -l disk.img` or `file disk.img` prints the exact sector count (`202752`) right out of the box on Linux!
- **Next step in TSK:** Once you know the starting sector (`2048`), you can list every file inside the partition (even deleted ones!) using `fls -o 2048 disk.img` and extract files with `icat -o 2048 disk.img <inode>`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
