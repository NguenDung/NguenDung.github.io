---
title: "TryHackMe — Digital Forensics: Chain of Custody, Hashing & Timeline Triage"
description: "Preserving disk images read-only and correlating MACB filesystem timestamps — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-10-26"
slug: "thm-digital-forensics-case-timeline-methods"
category: "Forensics"
series: "tryhackme"
seriesOrder: 27
difficulty: "Beginner"
tags: ["tryhackme", "forensics", "disk-memory", "blue-team"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 5
---

Running `mount -o ro` on an uncleanly unmounted ext4 disk image without adding `noload` is one of the fastest ways to ruin a forensic case: the Linux kernel replays the filesystem journal anyway, silently mutating blocks and invalidating your acquisition hash before you read a single file. **TryHackMe — Digital Forensics** builds the opposite habit—treating evidence preservation, cryptographic verification, and **MACB timeline reconstruction** as strict engineering invariants rather than afterthoughts.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Acquisition, Hashing, and Partition Offsets

Before inspecting any artifact, separate the master acquisition from your working copy. Whether capturing a physical drive through a hardware write-blocker or handling an `.E01` / `.raw` image in an investigation directory, record the examiner, UTC acquisition time, and SHA-256 digest immediately. Raw `dd` images store flat sector bytes paired with an external `.sha256` manifest, whereas Expert Witness Format (`.E01`) containers split evidence into compressed chunks with per-block CRC32 checksums and embedded MD5/SHA-256 footers verified by `ewfverify`. Legacy tools still print MD5, so keep SHA-256 alongside it to remove collision ambiguity and mark the working copy read-only:

```bash
$ sha256sum workstation_disk.raw > workstation_disk.raw.sha256
$ chmod 444 workstation_disk.raw
$ ewfverify workstation_disk.E01 2>/dev/null || sha256sum -c workstation_disk.raw.sha256
workstation_disk.raw: OK
$ mmls workstation_disk.raw
DOS Partition Table
Offset Sector: 0
Units are in 512-byte sectors

      Slot      Start        End          Length       Description
000:  Meta      0000000000   0000000000   0000000001   Primary Table (#0)
001:  -------   0000000000   0000002047   0000002048   Unallocated
002:  000:00    0000002048   0004192255   0004190208   NTFS / exFAT (0x07)
```

That `2048`-sector offset ($2048 \times 512 = 1{,}048{,}576$ bytes) is where Sleuth Kit tools (`fsstat`, `fls`, `istat`, `icat`) begin parsing the NTFS Volume Boot Record (`$Boot`). Using offline Sleuth Kit parsers instead of mounting the image avoids kernel side effects altogether; if you must loop-mount an ext4 partition, pass `-o ro,noexec,nodev,nosuid,noload` explicitly.

```text
Raw Image (.raw / .E01)
   |-- sha256sum + chmod 444 (immutability lock)
   |-- mmls -> sector offset 2048 (1,048,576 bytes)
   |-- istat -> $MFT Entry ($SI 0x10 vs $FN 0x30)
   +-- fls + TZ=UTC mactime -> unified CSV timeline
```

---

## Inside MACB and NTFS `$MFT` Timestomping

Filesystems track four temporal dimensions—**MACB**:

- **M (Modified):** Last write to the file's data stream.
- **A (Accessed):** Last read operation (often deferred or disabled via `relatime` on Linux or `NtfsDisableLastAccessUpdate` on modern Windows).
- **C (Changed / `$MFT` Modified):** Last metadata change—permissions, link count, rename, or size. On Linux (`ctime`), this never means creation time.
- **B (Born / Created):** Initial entry allocation (`crtime` on ext4, `Created` on NTFS).

Under the hood, NTFS stores timestamps as 64-bit `FILETIME` counts of 100-nanosecond intervals since `1601-01-01 00:00:00 UTC`. Crucially, each 1,024-byte `$MFT` record carries **two** separate timestamp structures:

- **`$STANDARD_INFORMATION` (`0x10`):** Read by Explorer and modified directly by userland APIs such as `SetFileTime()` or tools like `timestomp`.
- **`$FILE_NAME` (`0x30`):** Maintained by the NTFS kernel driver during file creation, moves, or renames—userland processes cannot rewrite `$FN` timestamps directly.

Querying both attributes with `istat` catches backdated binaries immediately:

```bash
$ istat -o 2048 workstation_disk.raw 48219
MFT Entry Header Values:
Entry: 48219        Sequence: 4
$LogFile Sequence Number: 19402812
Links: 1

$STANDARD_INFORMATION Attribute Values:
Flags: Archive
Created:        2021-03-14 08:00:00.000000000 (UTC)
File Modified:  2021-03-14 08:00:00.000000000 (UTC)
MFT Modified:   2021-03-14 08:00:00.000000000 (UTC)

$FILE_NAME Attribute Values:
Name: svchost_helper.exe
Created:        2025-09-22 19:41:13.482019200 (UTC)
File Modified:  2025-09-22 19:41:13.510294100 (UTC)
```

Three red flags jump out here: exact `.000000000` sub-second zeroes in `$SI`, a `$FN` creation date four years newer than `$SI`, and a high `$MFT` entry number (`48219`) inconsistent with genuine 2021 OS installation files. For deeper verification, cross-check `$UsnJrnl:$J`, `$LogFile` LSN sequences, and directory `$I30` B-tree indexes: even when an attacker wipes `$SI` or deletes a staging binary so its `$MFT` record gets reallocated, `$UsnJrnl` appends `USN_REASON_FILE_CREATE` and `USN_REASON_DATA_EXTEND` records monotonically in true chronological order, and `$I30` index slack often retains the deleted filename alongside its original `$FN` timestamps.

On Linux investigations, watch for a different trap: `ctime` (`C`) tracks inode metadata updates (`chmod`, `chown`, `mv`, link count changes) rather than creation time. True birth time (`crtime` / `B`) on `ext4` is only stored in larger 256-byte inodes and exposed via the `statx` syscall or `debugfs -R "stat <inode>"`, so older utilities quietly print `-` for birth time.

---

## Reconstructing a UTC Super-Timeline

Rather than clicking through directories manually, dump every allocated and deleted `$MFT` entry into a Sleuth Kit bodyfile with `fls` and sort chronologically in UTC using `mactime`:

```bash
$ fls -r -m "/" -o 2048 workstation_disk.raw > case_bodyfile.txt
$ TZ=UTC mactime -b case_bodyfile.txt -d 2025-09-22..2025-09-24 > timeline_utc.csv
$ grep -iE "svchost_helper|Downloads|Temp" timeline_utc.csv | head -n 6
Mon Sep 22 2025 19:40:58,524288,macb,r/rrwxrwxrwx,0,0,48215,/Users/alice/Downloads/invoice_q3.zip
Mon Sep 22 2025 19:41:13,184320,.a.b,r/rrwxrwxrwx,0,0,48219,/Users/alice/AppData/Local/Temp/svchost_helper.exe
Mon Sep 22 2025 19:41:15,184320,m.c.,r/rrwxrwxrwx,0,0,48219,/Users/alice/AppData/Local/Temp/svchost_helper.exe
Mon Sep 22 2025 19:42:02,4096,.a..,r/rrwxrwxrwx,0,0,10412,/Windows/Prefetch/SVCHOST_HELPER.EXE-3A19F2C0.pf
```

Watch the `macb` bitfield column from top to bottom: `invoice_q3.zip` lands in `Downloads` at `19:40:58`; fifteen seconds later, `svchost_helper.exe` is created (`b`) in `Temp`, written and metadata-updated (`m.c.`), and at `19:42:02` Windows writes a Prefetch file (`SVCHOST_HELPER.EXE-3A19F2C0.pf`) whose embedded hash reflects the executable's directory path and whose internal metadata tracks both run count and the last eight execution timestamps.

When correlating FAT32 or exFAT USB drives with NTFS hosts, remember FAT stores timestamps in *local wall-clock time* at coarse 2-second write granularity (and date-only access resolution), whereas NTFS stores UTC at 100-nanosecond resolution. For multi-source cases combining `.evtx` logs, registry hives (`ShimCache` / `Amcache`), and browser SQLite databases, use Plaso (`log2timeline.py` / `psort.py`) so every artifact lands on one normalized UTC axis.

---

## Case Integrity and Triage Controls

```bash
# Re-verify evidence immutability and log exact forensic environment before closing the case
sha256sum -c workstation_disk.raw.sha256
```

- **Capture volatile memory first:** Live RAM, decrypted volumes, unlinked `/proc` binaries, and open network sockets vanish on shutdown; acquire volatile memory before imaging disks whenever incident policy permits.
- **Pin every parser to UTC:** Mixing local-timezone browser history with UTC `$MFT` timestamps shifts lateral-movement windows by hours and breaks cross-host correlation during incident triage.
- **Archive hashes and command transcripts:** Re-run `sha256sum -c` at handoff and preserve your `mmls`, `fls`, `istat`, and `mactime` command logs so every timeline conclusion remains independently reproducible.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/protections/sui.gif)
