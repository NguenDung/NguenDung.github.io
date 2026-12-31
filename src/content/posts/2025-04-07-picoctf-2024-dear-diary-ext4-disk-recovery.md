---
title: "picoCTF 2024 — Dear Diary: Recovering Deleted Files from ext4 Disk Images"
description: "Inspecting partition offsets with `mmls`, listing deleted inodes via `fls`, and carving evidence safely with `icat` from Sleuth Kit."
pubDate: "2025-04-07"
slug: "picoctf-2024-dear-diary-ext4-disk-recovery"
category: "Forensics"
series: "picoctf"
seriesOrder: 101
difficulty: "Intermediate"
tags: ["picoctf","forensics","disk-memory","linux","bash-cli"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2024 — Dear Diary: Recovering Deleted Files from ext4 Disk Images**, focusing on **Read-only ext4 partition inspection and deleted inode recovery using The Sleuth Kit** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Overview & Security Context

Inspecting partition offsets with `mmls`, listing deleted inodes via `fls`, and carving evidence safely with `icat` from Sleuth Kit.

### Root Cause & Core Principle
Deleting a file removes its directory link while leaving data blocks intact on disk until overwritten, enabling forensic recovery.

| Field | Detail |
|---|---|
| **Core Focus** | Read-only ext4 partition inspection and deleted inode recovery using The Sleuth Kit |
| **Difficulty** | Intermediate |
| **Category** | Forensics |
| **Tags** | `#picoctf` · `#forensics` · `#disk-memory` · `#linux` · `#bash-cli` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Inspect disk image partitions and recover deleted inode contents read-only
mmls disk.flag.img
fls -r -d -o 2048 disk.flag.img
icat -o 2048 disk.flag.img 15
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Mount or inspect forensic disk images strictly read-only (`-o ro,noload`) after recording SHA-256 hashes.
- **Action:** Use full-disk encryption (LUKS/BitLocker) so decommissioned media cannot leak deleted data.
- **Action:** Document partition sector offsets (`mmls`) before extracting file artifacts.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
