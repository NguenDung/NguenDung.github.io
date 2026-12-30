---
title: "picoCTF — Endianness v2: Recovering Swapped 32-Bit File Magic Headers"
description: "Diagnosing corrupted JPEG/PNG magic bytes reversed in 4-byte little-endian chunks and restoring clean binary files cleanly in Python."
pubDate: "2023-10-28"
slug: "picoctf-2024-endianness-v2-bytes"
category: "Forensics"
series: "picoctf"
seriesOrder: 88
difficulty: "Beginner"
tags: ["picoctf", "forensics", "encoding", "polyglot", "automation", "steganography"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **picoCTF — Endianness v2: Recovering Swapped 32-Bit File Magic Headers**, breaking down **32-bit word byte-order swapping and file signature verification** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## 1. Overview & Technical Context

Diagnosing corrupted JPEG/PNG magic bytes reversed in 4-byte little-endian chunks and restoring clean binary files cleanly in Python.

### Root Cause & Security Principle
Writing 32-bit words with mismatched host/network endianness scrambles every 4-byte group, breaking standard file signature detectors.

| Field | Detail |
|---|---|
| **Core Focus** | 32-bit word byte-order swapping and file signature verification |
| **Difficulty** | Beginner |
| **Tags** | `#picoctf` · `#forensics` · `#encoding` · `#polyglot` · `#automation` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```python
# Reverse each 4-byte word in a binary file to restore swapped endianness
data = open("challengefile", "rb").read()
fixed = b"".join(data[i:i+4][::-1] for i in range(0, len(data), 4))
open("restored.jpg", "wb").write(fixed)
print("Restored magic:", fixed[:4].hex())
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Inspect the first 16 bytes with xxd or hexdump -C whenever file reports "data".
- **Action:** Check for 2-byte, 4-byte, or full-file byte reversal against known magic numbers (FFD8FFE0, 89504E47).
- **Action:** Verify the restored file cleanly with file and exiftool.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
