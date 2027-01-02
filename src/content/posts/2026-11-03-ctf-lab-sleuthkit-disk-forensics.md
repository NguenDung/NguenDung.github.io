---
title: "CTF Field Lab — Disk Image Analysis with The Sleuth Kit"
description: "Read-only Linux disk forensics field guide: partitioning with mmls, filesystem listing with fls, inode extraction with icat, and timeline generation with mactime."
pubDate: "2026-02-01"
slug: "ctf-lab-sleuthkit-disk-forensics"
category: "Forensics"
series: "ctf-labs"
seriesOrder: 2
difficulty: "Intermediate"
tags: ["ctf-labs", "forensics", "disk-memory", "linux", "ssh"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 5
---

Halloo **SuiiKawaii** dessu!! Whenever a Blue Team or DFIR challenge hands you a raw `.dd` or `.img` disk image, the worst mistake you can make is running `mount -o loop` directly on the evidence. Even a standard mount can replay an ext4 journal or touch metadata—**The Sleuth Kit (TSK)** lets you inspect partitions, deleted inodes, unallocated blocks, and timelines completely read-only at the byte level.

![Suisei Intro](/assets/images/markdown/suii.gif)

---

## Evidence Integrity & Read-Only Analysis

Forensic analysis starts with cryptographic verification. Compute the SHA-256 digest of the raw image before touching it, make a working copy (or set permissions `chmod 0444`), and keep all TSK outputs in a separate `analysis/` folder. TSK tools parse MBR/GPT headers and filesystem structures directly from disk offsets without asking the kernel to mount the volume.

```bash
# 1. Establish chain-of-custody hash and inspect partition table
sha256sum evidence.dd > analysis/evidence.sha256
mmls evidence.dd

# Example mmls output (512-byte sectors):
# DOS Partition Table
# Offset Sector: 0
# Units are in 512-byte sectors
#
#       Slot      Start        End          Length       Description
# 000:  Meta      0000000000   0000000000   0000000001   Primary Table (#0)
# 001:  -------   0000000001   0000002047   0000002047   Unallocated
# 002:  000:00    0000002048   0000206847   0000204800   Linux (0x83)
# 003:  000:01    0000206848   0002097151   0001890304   Linux (0x83)
```

Notice the `Start` column: partition `002` begins at sector `2048` (1 MiB alignment), and partition `003` begins at sector `206848`. Almost every TSK filesystem command accepts `-o <start_sector>` (assuming default 512-byte sectors; if `mmls` reports 4096-byte sectors, pass `-b 4096`).

---

## Filesystem Metadata, Inodes & Deleted Files

Once you know the target partition offset, run `fsstat` to confirm the filesystem type (`ext4`, `NTFS`, `FAT32`), block size, last mount path, and journal inode. Then use `fls` to walk directory entries—deleted entries appear flagged with an asterisk (`*`).

```bash
# Inspect filesystem geometry on partition 003 (offset 206848)
fsstat -o 206848 evidence.dd | head -n 20

# List active and deleted files recursively; grep for high-value artifacts
fls -r -p -o 206848 evidence.dd | grep -iE "ssh|bash_history|cron|secret|\.bak|\*"

# Example fls output:
# r/r * 131084:  home/analyst/.bash_history (deleted)
# r/r * 131091:  tmp/.stage_payload.sh (deleted)
# r/r 14502:     home/analyst/.ssh/authorized_keys

# Inspect inode metadata (timestamps, permissions, block pointers) and carve contents
istat -o 206848 evidence.dd 131084
icat -o 206848 evidence.dd 131084 > analysis/recovered_bash_history.txt
```

Understanding `fls` prefixes saves confusion during live triage:
- `r/r`: Regular file (first `r` = directory entry type, second `r` = inode metadata type).
- `d/d`: Directory.
- `*`: Unallocated (deleted) entry whose inode number is still referenced in the directory block.
- `(realloc)`: The original inode was reused by a newer file—meaning `icat` on that inode will return the newer file's contents rather than the deleted file.

---

## Unallocated Space & Journal Inspection

When a file is deleted and its inode has already been zeroed or reallocated, `icat` cannot reconstruct it directly. You can still extract every unallocated data block with `blkls` and search for plaintext fragments, or inspect the ext4 journal (`inode 8` by default) to recover recent metadata/data transactions.

```bash
# Dump all unallocated blocks in partition 003 for keyword & string carving
blkls -o 206848 evidence.dd > analysis/unallocated.blk
strings -n 8 -t d analysis/unallocated.blk | grep -iE "BEGIN OPENSSH|flag\{|curl "

# Inspect ext4 journal entries (usually inode 8; confirm via fsstat)
jls -o 206848 evidence.dd 8 | head -n 15
```

If you locate an ASCII string offset in `unallocated.blk`, divide that byte offset by the filesystem block size from `fsstat` (typically `4096`), then map it back with `blkcalc -u <blkls_block> -o 206848 evidence.dd` to find the original filesystem block address.

---

## Building a MACB Forensic Timeline

Isolated files rarely tell the whole story—an attacker might drop a script, run it, modify `/etc/crontab`, and delete the script two minutes later. Generating a chronological **MACB** timeline correlates every filesystem event across the entire partition:

- **M (Modified):** File content changed (`mtime`).
- **A (Accessed):** File read (`atime`, subject to `relatime`/`noatime` mount options).
- **C (Changed / MFT Changed):** Inode metadata—permissions, owner, link count, or `mtime`—changed (`ctime`).
- **B (Born / Created):** File creation time (`crtime` on ext4/NTFS).

```bash
# Generate bodyfile (with -r recursive and -m mountpoint prefix) and render UTC timeline
fls -r -m "/" -o 206848 evidence.dd > analysis/bodyfile.txt
mactime -b analysis/bodyfile.txt -d -z UTC > analysis/timeline.csv

# Filter timeline to the incident window
grep "2026-01-18" analysis/timeline.csv | head -n 12

# Example mactime CSV snippet:
# Date,Size,Type,Mode,UID,GID,Meta,File Name
# Sun Jan 18 2026 03:14:09,412,m.cb,r/rrwxr-xr-x,1000,1000,131091,/tmp/.stage_payload.sh (deleted)
# Sun Jan 18 2026 03:14:42,1024,.a..,r/rrw-------,1000,1000,14502,/home/analyst/.ssh/authorized_keys
```

Look closely at discrepancies between `M` and `C`: if an attacker uses `touch -d "2023-01-01"` (timestomping) to backdate a binary's `mtime`, the kernel still updates `ctime` (`C`) to the current wall-clock time—making `..c.` anomalies jump straight out of `timeline.csv`.

---

## Defensive & Chain-of-Custody Takeaways

- **Preserve raw images untouched:** Always capture disk images with write-blockers or read-only snapshots (`dd`, `ewfacquire`) and verify `sha256sum` before and after analysis.
- **Enable immutable remote logging:** Local `.bash_history` and `/var/log/*` files are easily wiped; ship auditd (`execve`), `sshd`, and syslog events off-host in real time.
- **Audit SSH persistence paths:** Monitor `~/.ssh/authorized_keys`, systemd user units, and `/tmp` or `/dev/shm` execution events rather than relying solely on `mtime` checks.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Wah](/assets/images/suisei/chibi.gif)
