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
readingTime: 6
---

Mounting a suspect `.dd` disk image with `mount -o loop`—even when you remember `-o ro`—can silently alter the evidence you are trying to preserve. On a dirty ext3 or ext4 volume, the Linux kernel still replays pending journal transactions unless you explicitly pass `norecovery,ro` and hardware or block-layer write protection sits underneath. **The Sleuth Kit (TSK)** avoids the host kernel's filesystem driver entirely, parsing raw partition tables, superblocks, inodes, and unallocated clusters strictly read-only from byte offsets.

![Suisei Intro](/assets/images/markdown/suii.gif)

---

## Chain of Custody & Raw Disk Geometry

Forensic triage begins with cryptographic hashing and a working copy. Compute the SHA-256 digest of the raw image first, mark the original read-only (`chmod 0444`), and keep every extracted file in a dedicated `analysis/` directory.

```text
Raw Disk Image (evidence.dd)
├── Sector 0         : MBR / Protective MBR + GPT Header
├── Sectors 1..2047  : Unallocated alignment gap
├── Partition 002    : Start sector 2048    (Linux /boot)
└── Partition 003    : Start sector 206848  (Linux root ext4)
      ├── +1024 B    : ext4 Superblock (block size, inode count, journal inode)
      ├── Block Grps : Block/Inode Bitmaps + Inode Table
      └── Data Area  : Directory entries, file extents, and unallocated blocks
```

Inspect the partition layout with `mmls` before running any filesystem tool:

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

Notice the `Start` column: partition `003` begins at sector `206848`. Almost every TSK filesystem utility accepts `-o <start_sector>` using the sector size reported by `mmls`. Watch out for modern 4Kn enterprise NVMe or external drives where `mmls` reports `Units are in 4096-byte sectors`: in that case, pass `-b 4096` alongside `-o` so TSK multiplies the offset by `4096` rather than `512`. Remember too that ext4 places its primary superblock at a fixed `1024`-byte offset inside the partition regardless of block size, which is why `fsstat` finds it cleanly as soon as `-o` (and `-b`, if needed) matches the partition start.

---

## Inside POSIX Deletion: fls, istat, and icat

Once you have the partition offset, run `fsstat` to confirm the filesystem type (`ext4`, `NTFS`, `FAT32`), block size, last mount path, and journal inode. Then walk the directory tree with `fls`—deleted entries appear flagged with an asterisk (`*`).

```bash
# Inspect filesystem geometry on partition 003 (offset 206848)
fsstat -o 206848 evidence.dd | head -n 25

# List active and deleted files recursively; filter for high-value paths
fls -r -p -o 206848 evidence.dd | grep -iE "ssh|bash_history|cron|secret|\.bak|\*"

# Example fls output:
# r/r * 131084:  home/analyst/.bash_history (deleted)
# r/r * 131091:  tmp/.stage_payload.sh (deleted)
# r/r 14502:     home/analyst/.ssh/authorized_keys

# Inspect inode metadata (timestamps, permissions, extents) and carve contents
istat -o 206848 evidence.dd 131084
icat -o 206848 evidence.dd 131084 > analysis/recovered_bash_history.txt
```

Understanding *why* `icat` still works after `rm` helps you spot when recovery will fail. When a Linux process calls `unlink()`, the filesystem removes or zeros the filename pointer inside the parent directory block, decrements the inode's link count, and flips the inode and block-allocation bitmap bits back to free. On ext2/ext3, indirect block pointers in the inode were often zeroed on deletion, whereas ext4 **extent trees** frequently preserve contiguous block-range descriptors inside the unallocated inode unless overwritten—keeping `istat` and `icat` effective until new writes claim those clusters or `TRIM`/discard clears the underlying SSD blocks.

Pay close attention to `fls` tags during triage:
- `r/r` vs `d/d` vs `l/l`: Regular file, directory, or symlink (first letter = directory entry type, second letter = inode metadata type; a mismatch such as `r/d` hints at inode reuse or corruption).
- `*`: Unallocated directory entry whose inode number is still referenced inside the directory block.
- `(realloc)`: The original inode number was reassigned to a brand-new file—running `icat` on that inode extracts the *newer* file's contents rather than the deleted artifact.
- `$OrphanFiles`: TSK's virtual directory (`fls -r -o 206848 evidence.dd | grep OrphanFiles`) for unallocated inodes whose directory entry was overwritten—or files that a running process unlinked while keeping an open file descriptor.

---

## Carving Unallocated Clusters and the ext4 Journal

When a deleted file's inode has already been zeroed (standard behavior on older ext3/ext4 cleanup or after heavy disk churn) or reallocated, `icat` cannot follow its block pointers. You still have two strong recovery paths: unallocated cluster carving and journal inspection.

```bash
# Dump all unallocated data blocks in partition 003 for string/signature carving
blkls -o 206848 evidence.dd > analysis/unallocated.blk
strings -n 8 -t d analysis/unallocated.blk | grep -iE "BEGIN OPENSSH|curl |crontab"

# Map a byte offset inside unallocated.blk (e.g., byte 8396800 with 4096B blocks -> blk 2050)
blkcalc -u 2050 -o 206848 evidence.dd

# Inspect ext4 journal transactions (usually inode 8; confirm via fsstat)
jls -o 206848 evidence.dd 8 | head -n 20
```

`blkls` extracts every unallocated block into a contiguous stream (`unallocated.blk`). If `strings -t d` locates a payload at decimal byte offset `8396800` and `fsstat` shows `4096`-byte blocks, dividing `8396800 / 4096` gives unallocated block index `2050`; passing `-u 2050` to `blkcalc` maps it back to the exact original filesystem block address so you can dump surrounding blocks with `blkcat`.

Meanwhile, the ext4 journal (`jbd2`, usually inode `8`) acts as a circular ring buffer storing recent metadata blocks (and full data blocks under `data=journal`). Walking `jls` and dumping specific journal blocks with `jcat` can recover directory entries and inode timestamps from *before* an attacker ran `rm` or `chmod`, even after the live inode table updated.

---

## MACB Timelines and Catching Timestomping

Single artifacts rarely capture the full sequence—an intruder may drop a loader into `/tmp`, install an SSH key, and delete the loader two minutes later. Generating a **MACB** timeline correlates every filesystem metadata change across the partition:

- **M (Modified):** File content changed (`mtime`).
- **A (Accessed):** File read (`atime`, though modern `relatime` or `noatime` mount flags skip updating `atime` on routine reads).
- **C (Changed / MFT Changed):** Inode metadata—permissions, owner, link count, or `mtime` itself—changed (`ctime`).
- **B (Born / Created):** File creation time (`crtime` on ext4 and NTFS).

```bash
# Generate bodyfile (-r recursive, -m mount prefix) and render a UTC CSV timeline
fls -r -m "/" -o 206848 evidence.dd > analysis/bodyfile.txt
mactime -b analysis/bodyfile.txt -d -z UTC > analysis/timeline.csv

# Filter timeline to the suspected incident window
grep "2026-01-18" analysis/timeline.csv | head -n 12

# Example mactime CSV snippet:
# Date,Size,Type,Mode,UID,GID,Meta,File Name
# Sun Jan 18 2026 03:14:09,412,m.cb,r/rrwxr-xr-x,1000,1000,131091,/tmp/.stage_payload.sh (deleted)
# Sun Jan 18 2026 03:14:42,1024,.a..,r/rrw-------,1000,1000,14502,/home/analyst/.ssh/authorized_keys
```

Pay special attention to **`M` vs `C` and `B` discrepancies**. Standard user-space utilities like `touch -d "2023-01-01"` (timestomping) call `utimensat()`, which backdates `mtime` and `atime`—but the Linux kernel unconditionally sets `ctime` (`C`) to the current wall-clock time whenever metadata is altered, and leaves `crtime` (`B`) untouched. Inspecting the raw inode with `istat` also reveals nanosecond resolution: `touch` timestamps constructed from coarse dates often leave `.000000000` zeroed nanoseconds on `mtime` while `ctime` and `crtime` retain sub-second jitter. On NTFS images analyzed with TSK, apply the same principle by comparing the user-modifiable `$STANDARD_INFORMATION` attribute timestamps in `istat` against the kernel-managed `$FILE_NAME` attribute timestamps—ordinary userland timestomping updates `$STANDARD_INFORMATION` while leaving `$FILE_NAME` intact.

---

## Defensive & Chain-of-Custody Takeaways

- **Acquire images safely:** Capture suspect volumes using hardware write-blockers or immutable cloud snapshots (`dd`, `ewfacquire`) and verify `sha256sum` digests before and after analysis.
- **Stream execution telemetry off-host:** Local `.bash_history` and `/var/log/*` files are trivial to truncate or unlink; forward `auditd` (`execve`, `proctitle`), `sshd`, and kernel logs to a remote SIEM in real time.
- **Monitor persistence and volatile paths:** Alert on writes to `~/.ssh/authorized_keys`, user `systemd` units, `/tmp` or `/dev/shm` executions, and running processes whose `/proc/<pid>/exe` resolves as `(deleted)`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Wah](/assets/images/suisei/chibi.gif)
