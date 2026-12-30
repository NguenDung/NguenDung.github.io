---
title: "picoCTF — Disk, disk, sleuth!: Partition Layouts & srch_strings Triage"
description: "Using The Sleuth Kit (mmls, fls, srch_strings) to inspect raw disk images cleanly without mounting untrusted filesystems directly on the host."
pubDate: "2023-04-09"
slug: "picoctf-2021-disk-disk-sleuth"
category: "Forensics"
series: "picoctf"
seriesOrder: 81
difficulty: "Beginner"
tags: ["picoctf", "forensics", "disk-memory", "linux", "ctf", "threat-hunting"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **picoCTF — Disk, disk, sleuth!: Partition Layouts & srch_strings Triage**, breaking down **Read-only raw disk image inspection with The Sleuth Kit** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Overview & Technical Context

Using The Sleuth Kit (mmls, fls, srch_strings) to inspect raw disk images cleanly without mounting untrusted filesystems directly on the host.

### Root Cause & Security Principle
Mounting untrusted disk images directly risks kernel parser issues or accidental timestamp changes; read-only Sleuth Kit CLI tools stay safe and reproducible.

| Field | Detail |
|---|---|
| **Core Focus** | Read-only raw disk image inspection with The Sleuth Kit |
| **Difficulty** | Beginner |
| **Tags** | `#picoctf` · `#forensics` · `#disk-memory` · `#linux` · `#ctf` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```bash
# Inspect partition table and scan printable ASCII strings read-only
mmls disk.img
srch_strings -t d disk.img | grep -i "picoCTF"
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Verify SHA-256 hashes of forensic disk images before and after analysis.
- **Action:** Prefer read-only Sleuth Kit utilities (mmls, fls, icat) over direct host mounts.
- **Action:** Document partition sector offsets clearly when running fls -o <offset>.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
