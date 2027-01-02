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

Rule one when handed an unknown disk image—whether from a compromised cloud snapshot or a CTF prompt—is never run `mount -o loop` directly on your host. Kernel filesystem drivers are complex C parsers built for speed, not hostile media: even a read-only mount can replay a dirty journal unless `noload` is specified, update access metadata if misconfigured, or choke on corrupted superblocks. **The Sleuth Kit (TSK)** avoids the kernel completely, parsing raw partition tables and ext4 structures strictly from user space. That makes **picoCTF — Disk, disk, sleuth!** an ideal lab for learning evidence-safe image triage.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## Preserving Chain of Custody Before Inspection

The challenge hands you a gzipped raw disk image, `dds1-alpine.flag.img.gz`. Before touching any analysis tool, hash the original archive, keep the compressed copy intact with `gunzip -k`, and verify the decompressed image's magic header:

```bash
$ sha256sum dds1-alpine.flag.img.gz
a9f3...  dds1-alpine.flag.img.gz

$ gunzip -k dds1-alpine.flag.img.gz
$ chmod 444 dds1-alpine.flag.img
$ file dds1-alpine.flag.img
dds1-alpine.flag.img: DOS/MBR boot sector; partition 1 : ID=0x83, active, start-CHS ...
```

Marking the extracted raw image read-only (`chmod 444`) ensures neither you nor an errant script accidentally writes a byte back to the evidence copy.

---

## Reading the MBR Partition Geometry with `mmls`

A raw disk image is not a single filesystem—it begins with a 512-byte Master Boot Record (446 bytes of boot code, four 16-byte partition entries, and the `0x55AA` signature) followed by alignment padding and one or more partitions:

```text
  Byte 0             Byte 512           Byte 1,048,576 (Sector 2048)
  +------------------+------------------+-----------------------------------+
  | MBR Table (512B) | Unallocated Gap  | Partition 1: Linux ext4 (0x83)    |
  | Sectors 0..0     | Sectors 1..2047  | Superblock @ +1024B | Inodes/Data |
  +------------------+------------------+-----------------------------------+
```

Run `mmls` (Media Management List) to print the exact sector geometry before invoking any filesystem-level command:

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

Notice why `Start = 2048` matters. Standard 512-byte sectors place Partition 1 at byte offset `2048 * 512 = 1048576` (a 1 MiB alignment boundary). If you forget `-o 2048` when calling `fls`, TSK reads byte `1024` from the start of the disk looking for ext4's `0xEF53` superblock magic, finds zeros inside the unallocated gap, and fails with `Cannot determine file system type`.

---

## Rapid String Sweeps with `srch_strings`

When hunting for known markers (`picoCTF{`, domains, SSH keys, or IOCs), `srch_strings` scans the *entire* raw disk—allocated files, deleted blocks, and unallocated slack space alike. Passing `-t d` prints the exact **decimal byte offset** next to each match:

```bash
$ srch_strings -t d dds1-alpine.flag.img | grep -i "picoCTF"
12904448 picoCTF{...redacted_flag_body...}
```

### Subtle Gotchas with Raw String Searches

- **Encoding blindness by default:** Plain `srch_strings` extracts ASCII strings; when triaging Windows NTFS images, UTF-16LE artifacts require `-e l` (`srch_strings -e l -t d`), otherwise Registry paths and PowerShell logs disappear.
- **Strings lack file ownership:** Finding a string at byte `12904448` tells you *what* exists on disk, not *whether* it lives inside `/root/flag.txt`, an old log, or unallocated space from a deleted file.

---

## Walking Files & Mapping Byte Offsets Back to Inodes

To explore the Linux directory tree safely, pass `-o 2048` to `fls` (File List) and extract target inodes with `icat`:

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

Entries marked with `*` in `fls -r` indicate deleted files whose directory entry still points to an unallocated inode.

Even better, you can deterministically connect the raw `srch_strings` offset (`12904448`) back to its owning inode without guessing filenames:

```bash
$ fsstat -o 2048 dds1-alpine.flag.img | grep -iE "file system type|block size"
File System Type: Ext4
Block Size: 1024
```

1. Subtract the partition byte offset (`2048 * 512 = 1048576`) from the raw string offset: `12904448 - 1048576 = 11855872`.
2. Divide by the filesystem block size (`11855872 // 1024 = 11578`) to obtain the filesystem block number.
3. Resolve the block to its inode and inspect MACB (Modified, Accessed, Changed, Born) timestamps:

```bash
$ ifind -o 2048 -d 11578 dds1-alpine.flag.img
16386
$ istat -o 2048 dds1-alpine.flag.img 16386
```

If `ifind` reports `Inode not found`, the string sits in unallocated space—meaning the file was already unlinked and its block pointers were cleared, prompting a carve rather than a simple `icat`.

---

## Forensics & Incident Response Takeaways

- **Stay in user space:** Keep host kernels off untrusted media by starting with `mmls`, `fsstat`, `fls`, and `icat`, reserving read-only `qemu-nbd` or loopback mounts for isolated analysis VMs when LVM or LUKS volumes require decryption.
- **Document hashes and offsets:** Log your input `sha256sum`, `mmls` sector offsets, and `fsstat` block size so every recovered artifact and `mactime` timeline entry (`fls -r -m / -o 2048`) remains reproducible during formal incident review.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/crypto/sui.gif)
