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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ In digital forensics, brilliance at carving artifacts means nothing if one careless command mutates the evidence before analysis even starts. **TryHackMe — Digital Forensics** focuses on the discipline behind trustworthy findings: strict chain of custody, cryptographic verification, read-only acquisition, and **MACB filesystem timeline triage**.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Chain of Custody & Read-Only Evidence Handling

Every forensic workflow begins with an invariant: **never work directly on original media or your only copy**. Whether imaging a suspect USB drive via a hardware write-blocker or handling an `.E01`/`.raw` disk image in an incident folder, record the acquisition timestamp, examiner identity, and cryptographic hashes immediately.

While `md5sum` still appears in legacy case tools, pair or replace it with `sha256sum` to eliminate collision doubts, and mark your working image immutable or read-only before inspecting partitions:

```bash
$ sha256sum workstation_disk.raw > workstation_disk.raw.sha256
$ chmod 444 workstation_disk.raw
$ mmls workstation_disk.raw
DOS Partition Table
Offset Sector: 0
Units are in 512-byte sectors

      Slot      Start        End          Length       Description
000:  Meta      0000000000   0000000000   0000000001   Primary Table (#0)
001:  -------   0000000000   0000002047   0000002048   Unallocated
002:  000:00    0000002048   0004192255   0004190208   NTFS / exFAT (0x07)
```

Notice the partition offset (`2048` sectors $\times 512 = 1{,}048{,}576$ bytes). If you ever need to mount a Linux ext4 image via loop device rather than parsing it offline with Sleuth Kit, mount with `-o ro,noexec,nodev,nosuid,noload`—forgetting `noload` on an uncleanly unmounted ext4 journal causes the kernel to replay the journal and silently alter the disk!

---

## MACB Timestamps & Detecting Timestomping

Filesystems track four distinct temporal attributes—collectively known as **MACB**:

- **M (Modified):** Last time the file's *content* changed.
- **A (Accessed):** Last read (often disabled or deferred on modern OSes via `relatime`/`DisableLastAccess`).
- **C (Changed / MFT Entry Modified):** Last update to file *metadata* (permissions, ownership, rename, or size).
- **B (Born / Created):** Initial file creation timestamp (`crtime` on ext4, `Created` on NTFS).

On NTFS volumes, each file stores timestamps in **two** Master File Table (MFT) attributes: `$STANDARD_INFORMATION` (`$SI`, updated by standard Windows APIs and easily altered by userland tools like `timestomp`) and `$FILE_NAME` (`$FN`, updated strictly by the kernel during file creation, moves, or renames). Comparing both via `istat` exposes forged timestamps instantly:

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

Exact `.000000000` sub-second zeroes in `$SI` paired with a 2025 `$FN` creation time four years later is a textbook timestomping fingerprint.

---

## Building a Super-Timeline with Sleuth Kit

Rather than opening folders one by one, generate a unified bodyfile across active and deleted entries using `fls` and sort it chronologically in UTC with `mactime`:

```bash
$ fls -r -m "/" -o 2048 workstation_disk.raw > case_bodyfile.txt
$ TZ=UTC mactime -b case_bodyfile.txt -d 2025-09-22..2025-09-24 > timeline_utc.csv
$ grep -iE "svchost_helper|Downloads|Temp" timeline_utc.csv | head -n 6
Mon Sep 22 2025 19:40:58,524288,macb,r/rrwxrwxrwx,0,0,48215,/Users/alice/Downloads/invoice_q3.zip
Mon Sep 22 2025 19:41:13,184320,.a.b,r/rrwxrwxrwx,0,0,48219,/Users/alice/AppData/Local/Temp/svchost_helper.exe
Mon Sep 22 2025 19:41:15,184320,m.c.,r/rrwxrwxrwx,0,0,48219,/Users/alice/AppData/Local/Temp/svchost_helper.exe
Mon Sep 22 2025 19:42:02,4096,.a..,r/rrwxrwxrwx,0,0,10412,/Windows/Prefetch/SVCHOST_HELPER.EXE-3A19F2C0.pf
```

Reading the `macb` flags column left-to-right tells a crisp story: at `19:40:58`, `invoice_q3.zip` hits `Downloads`; fifteen seconds later, `svchost_helper.exe` is created (`b`) in `Temp`, written and metadata-updated (`m.c.`), and at `19:42:02` Windows generates a Prefetch entry confirming execution.

For multi-source investigations (Windows Event Logs `.evtx`, browser SQLite history, and registry hives alongside filesystem metadata), tools like `log2timeline.py` / `psort.py` (Plaso) unify all artifacts onto the same UTC axis.

---

## Forensic Integrity & Triage Checklist

```bash
# Re-verify evidence immutability at case sign-off
sha256sum -c workstation_disk.raw.sha256
```

- **Capture volatile state first:** Memory (`RAM`), network sockets, and mounted encrypted containers disappear on power-off; acquire RAM before pulling disk images whenever policy allows.
- **Pin every tool to UTC:** Mixing local browser timestamps with UTC NTFS MFT entries shifts your attack reconstruction by hours.
- **Verify hashes end-to-end:** Re-check `sha256sum -c` after analysis and archive your `fls`/`mactime` command history in the case log so every conclusion stays reproducible under peer review.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/protections/sui.gif)
