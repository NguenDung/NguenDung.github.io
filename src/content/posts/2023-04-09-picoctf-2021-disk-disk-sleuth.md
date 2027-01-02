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
readingTime: 5
---

Handing an unfamiliar raw disk image directly to `mount -o loop` is one of the fastest ways to pollute evidence or crash a parser. Kernel filesystem drivers are C code written for trusted local storage, not hostile or partially corrupted media: even `-o ro` can still replay an ext4 `jbd2` journal unless you remember `noload`, silently alter timestamps if misapplied, or fail on damaged superblocks. **The Sleuth Kit (TSK)** skips the host kernel VFS entirely and reads partition tables, superblocks, and inode tables straight from user space. **picoCTF — Disk, disk, sleuth!** walks through that exact user-space triage workflow on an Alpine Linux image.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## Staging Read-Only Evidence

The challenge distributes a gzipped raw disk image, `dds1-alpine.flag.img.gz`. Before touching any forensic utility, compute a SHA-256 digest of the archive, preserve the original compressed copy with `gunzip -k`, hash the extracted image, and lock its permissions read-only:

```bash
$ sha256sum dds1-alpine.flag.img.gz
a9f3...  dds1-alpine.flag.img.gz

$ gunzip -k dds1-alpine.flag.img.gz
$ chmod 444 dds1-alpine.flag.img
$ sha256sum dds1-alpine.flag.img
$ file dds1-alpine.flag.img
dds1-alpine.flag.img: DOS/MBR boot sector; partition 1 : ID=0x83, active, start-CHS ...
```

Recording hashes both before and after decompression gives you a clean baseline, while `chmod 444` stops an accidental redirect or tool flag from mutating a single byte of the working disk image.

---

## Partition Boundaries & MBR Geometry (`mmls`)

A whole-disk image is not a bare filesystem. It opens with a 512-byte Master Boot Record (446 bytes of bootstrap code, four 16-byte partition records, and the `0x55AA` boot signature), followed by alignment padding before the first partition begins:

```text
  Byte 0             Byte 512           Byte 1,048,576 (Sector 2048)
  +------------------+------------------+-----------------------------------+
  | MBR Table (512B) | Unallocated Gap  | Partition 1: Linux ext4 (0x83)    |
  | Sectors 0..0     | Sectors 1..2047  | Superblock @ +1024B | Inodes/Data |
  +------------------+------------------+-----------------------------------+
```

Run `mmls` (Media Management List) to map out the exact sector geometry before invoking any filesystem-aware TSK tool:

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

Notice two critical numbers in that table: `Units are in 512-byte sectors` and `Start = 0000002048`. Multiplying `2048 * 512` places Partition 1 at byte offset `1048576` (a 1 MiB alignment boundary). Every ext4 partition keeps its primary superblock `1024` bytes past the *partition* start—at byte `1049600`—storing the `0xEF53` magic, block size, inode count, and group descriptors. Omitting `-o 2048` on `fls` or `fsstat` reads byte `1024` inside the unallocated gap and fails with `Cannot determine file system type`.

On GPT disks (`EFI PART` at LBA 1), `mmls` reports each partition's starting LBA the same way, though 4K-native (`4096`-byte sector) images require `-b 4096`.

---

## Unparsed Stream Sweeps with `srch_strings`

When searching for a known token (`picoCTF{`), IP address, SSH key header, or hostname across an image, `srch_strings` scans the *entire* raw disk byte stream without caring about partition boundaries, filesystems, or allocation state. Passing `-t d` prints the exact **decimal byte offset** from byte `0` of the image alongside every matching string:

```bash
$ srch_strings -t d dds1-alpine.flag.img | grep -i "picoCTF"
12904448 picoCTF{...redacted_flag_body...}
```

### Edge Cases in Raw String Scanning

- **UTF-16LE blindness:** Plain `srch_strings` extracts 7-bit ASCII runs. On Windows NTFS images, Registry values, PowerShell script blocks, and NTFS `$MFT` filenames live in UTF-16LE—run `srch_strings -e l -t d` to catch little-endian wide strings.
- **No ownership or context:** A hit at byte `12904448` proves those bytes sit somewhere on disk, not whether they belong to an active config file, an old rotated log, or unallocated slack from a deleted file.
- **Fragmented files:** If a long artifact spans non-contiguous filesystem blocks, a contiguous linear string scan can split it across block boundaries, whereas filesystem-aware extraction reassembles the extent chain cleanly.

---

## Resolving Raw Offsets Back to Inodes (`fls`, `ifind`, `istat`)

Rather than stopping at a raw string hit, trace `12904448` back through the ext4 filesystem structures so you know *which* file owns it and when it was written. First check filesystem metadata with `fsstat` and walk directories with `fls`:

```bash
$ fsstat -o 2048 dds1-alpine.flag.img | grep -iE "file system type|block size|inode size"
File System Type: Ext4
Inode Size: 256
Block Size: 1024

$ fls -o 2048 dds1-alpine.flag.img
d/d 11:         lost+found
r/r 12:         extlinux.conf
d/d 14337:      boot
d/d 2049:       etc
d/d 16385:      root
```

Now convert the raw disk offset from `srch_strings` (`12904448`) into a partition-relative block index and ask `ifind` which inode claims that block:

1. Subtract the partition start byte offset (`2048 * 512 = 1048576`): `12904448 - 1048576 = 11855872`.
2. Divide by the `1024`-byte ext4 block size reported by `fsstat`: `11855872 // 1024 = 11578`.
3. Map block `11578` to its owning inode, inspect MACB (Modified, Accessed, Changed, Born) timestamps with `istat`, and extract the exact file bytes with `icat`:

```bash
$ ifind -o 2048 -d 11578 dds1-alpine.flag.img
16386

$ istat -o 2048 dds1-alpine.flag.img 16386
$ icat -o 2048 dds1-alpine.flag.img 16386
```

You can confirm the filename directly with `ffind -o 2048 dds1-alpine.flag.img 16386` (or `fls -r -o 2048 dds1-alpine.flag.img | grep 16386`), which maps inode `16386` straight to `root/flag.txt`—and notice `fls` marks unlinked directory entries with `*` when a file has been deleted.

---

## Ext4 Deletion Quirks & IR Documentation Habits

- **Know when `icat` stops working:** On ext4, unlinking a file typically clears the inode's extent/block pointers and sets `dtime` (`Deletion Time`). When that happens, `ifind` reports `Inode not found` for raw `srch_strings` hits because the block now sits in unallocated space—meaning you pivot to `blkls` (extracting unallocated blocks) plus signature carving (`foremost` or `scalpel`) rather than `icat`.
- **Keep kernels away from suspect media:** Start triage in user space (`mmls`, `fsstat`, `fls`, `ifind`, `icat`); when LVM or LUKS forces a mount, use an isolated VM with `qemu-nbd -r` or `mount -o ro,noload,noexec,nodev`.
- **Check unlinked entries and inline data:** `*` markers in `fls -r` flag unlinked directory entries whose `istat` timestamps may survive after `icat` fails, and ext4 `inline_data` files can store small payloads inside the 256-byte inode itself.
- **Log reproducible timelines:** Pair `fls -r -m / -o 2048 dds1-alpine.flag.img > body.txt` and `mactime -b body.txt -d` with your `sha256sum` hashes and `mmls` offsets.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/crypto/sui.gif)
