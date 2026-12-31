---
title: "picoCTF — Disk, disk, sleuth!: Partition Layouts & srch_strings Triage"
description: "Using The Sleuth Kit (mmls, fls, srch_strings) to inspect raw disk images cleanly without mounting untrusted filesystems directly on the host."
pubDate: "2023-04-21"
slug: "picoctf-2021-disk-disk-sleuth"
category: "Forensics"
series: "picoctf"
seriesOrder: 35
difficulty: "Beginner"
tags: ["picoctf", "forensics", "disk-memory", "linux", "ctf", "threat-hunting"]
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ In this forensics note we walk through **picoCTF — Disk, disk, sleuth!**, exploring how to inspect a raw Linux disk image safely from user space using **The Sleuth Kit** (`mmls`, `srch_strings`, `fls`, and `icat`) without ever mounting an untrusted filesystem on your host kernel.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## Challenge Context & Evidence Handling

The challenge provides a gzipped raw disk image named `dds1-alpine.flag.img.gz`. In digital forensics—whether solving a CTF or triaging a compromised VM snapshot—two habits come first:

1. **Preserve integrity:** Hash the evidence before and after decompression so you can prove your analysis copy wasn't modified.
2. **Avoid `mount -o loop` on untrusted images:** Mounting an arbitrary filesystem invokes kernel-level filesystem drivers (and risks mutating access timestamps or triggering parser bugs in malformed superblocks). User-space tools from **The Sleuth Kit (TSK)** read the raw image strictly read-only.

```bash
$ sha256sum dds1-alpine.flag.img.gz
a9f3...  dds1-alpine.flag.img.gz

$ gunzip -k dds1-alpine.flag.img.gz
$ file dds1-alpine.flag.img
dds1-alpine.flag.img: DOS/MBR boot sector; partition 1 : ID=0x83, active, start-CHS ...
```

---

## Mapping the Partition Layout with `mmls`

Before reading files or offsets, map the disk geometry with `mmls` (Media Management List). This prints the sector size, partition table type, and exact starting sector of every volume:

```bash
$ mmls dds1-alpine.flag.img
DOS Partition Table
Offset Sector: 0
Units are in 512-byte sectors

      Slot      Start        End          Length       Description
000:  Meta      0000000000   0000000000   0000000001   Primary Table (#0)
001:  -------   0000000001   0000002047   0000002047   Unallocated
002:  000:000   0000002048   0000262143   0000260096   Linux (0x83)
```

That output tells us two essential numbers:

- Each sector is **512 bytes** (`Units are in 512-byte sectors`).
- The Linux partition begins at sector **`2048`** (`2048 * 512 = 1048576` bytes from the start of the image).

---

## Fast Triage with `srch_strings`

When searching for known markers (like `picoCTF{`, domain names, or IOCs across unallocated slack space), The Sleuth Kit's `srch_strings` works like `strings` with better defaults for disk forensics. Passing `-t d` prints the **decimal byte offset** alongside every matching line:

```bash
$ srch_strings -t d dds1-alpine.flag.img | grep -i "picoCTF"
12904448 picoCTF{...redacted_flag_body...}
```

Why does the byte offset (`12904448`) matter? In real incident response, finding a string alone isn't enough—you often need to know *which file* or *whether unallocated space* holds that string. Because our Linux partition starts at byte `1048576`, subtracting that offset (`12904448 - 1048576 = 11855872`) gives the relative position inside the ext4 filesystem, which tools like `blkfind` or `ifind` can map straight back to a block and inode.

---

## Read-Only Filesystem Exploration (`fls` & `icat`)

To inspect the directory tree of the Linux partition without mounting it, pass the starting sector `-o 2048` from `mmls` to `fls` (File List):

```bash
$ fls -o 2048 dds1-alpine.flag.img
d/d 11:         lost+found
r/r 12:         extlinux.conf
d/d 14337:      boot
d/d 2049:       etc
d/d 16385:      root
...

$ fls -r -o 2048 dds1-alpine.flag.img | grep -iE "flag|root/"
r/r 16386:      root/flag.txt

$ icat -o 2048 dds1-alpine.flag.img 16386
```

Using `fls` with `-o 2048` lists directories and deleted entries (`*`), while `icat` extracts the raw bytes of inode `16386` directly to `stdout` without touching host mounts or filesystem metadata.

---

## Mapping Raw Byte Offsets Back to Inodes

When `srch_strings -t d` flags an interesting artifact inside a multi-gigabyte image, you can bridge that raw byte offset back to its owning file deterministically instead of guessing directory paths:

1. Subtract the partition start offset (`sector * 512`) from the raw `srch_strings` byte offset.
2. Divide by the filesystem block size reported by `fsstat -o 2048 dds1-alpine.flag.img` (typically `1024` or `4096` bytes on ext2/ext4) to get the filesystem block number.
3. Run `ifind -o 2048 -d <block_num>` to resolve the exact inode, then inspect its MACB timestamps with `istat -o 2048 <image> <inode>`.

```bash
$ fsstat -o 2048 dds1-alpine.flag.img | grep -iE "file system type|block size"
File System Type: Ext4
Block Size: 1024
```

This workflow turns a quick string hit into verifiable timeline evidence that holds up during formal triage.

---

## Forensics Takeaways

- **Keep raw images immutable:** Always work from a verified copy (`sha256sum`) and run user-space Sleuth Kit utilities rather than `mount -o loop` on untrusted media.
- **Anchor every command with `mmls`:** Record the sector size and partition start offset (`-o <sector>`) before running `fls`, `icat`, or `ifind`.
- **Combine speed with context:** `srch_strings -t d` gives rapid keyword triage across the whole image, while `fls`/`icat` confirm the exact file path, timestamps, and inode context.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
