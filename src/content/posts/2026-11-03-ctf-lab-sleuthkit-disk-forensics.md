---
title: "CTF Field Lab — Disk Image Analysis with The Sleuth Kit"
description: "Read-only Linux disk forensics field guide: partitioning with mmls, filesystem listing with fls, inode extraction with icat, and timeline generation with mactime."
pubDate: "2025-12-17"
slug: "ctf-lab-sleuthkit-disk-forensics"
category: "Forensics"
series: "ctf-labs"
seriesOrder: 3
difficulty: "Intermediate"
tags: ["ctf-labs", "forensics", "disk-memory", "linux", "ssh"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 4
---

# CTF Field Lab — Disk Image Analysis with The Sleuth Kit

Halloo **SuiiKawaii** dessu!! Disk image forensics is a staple in Blue Team CTFs! Here is my compact **Sleuth Kit (TSK)** command reference.

![Suisei](/assets/images/re/sui.gif)

## Task

Inspect a raw `.img` / `.dd` disk image, locate deleted or hidden files, and generate a MACB file-activity timeline safely without mounting.

---

## A little bit of Theory

- `mmls` locates partition offsets (in 512-byte sectors).
- `fsstat` prints filesystem metadata (ext4/FAT/NTFS block size, volume label).
- `fls -r -m /` generates a bodyfile that `mactime` turns into a chronological forensic timeline!

---

## Solution

```bash
# 1. Partition map
mmls evidence.img

# 2. List all files (deleted files show a * marker)
fls -r -o 2048 evidence.img | grep -iE "flag|secret|bash_history|ssh"

# 3. Extract a specific inode cleanly
icat -o 2048 evidence.img 1284 > recovered_file

# 4. Generate a MACB forensic timeline
fls -r -m / -o 2048 evidence.img > body.txt
mactime -b body.txt -d > timeline.csv
```

---

## Troubleshooting & Defense

- Always compute `sha256sum evidence.img` before and after analysis to preserve forensic chain-of-custody integrity.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
