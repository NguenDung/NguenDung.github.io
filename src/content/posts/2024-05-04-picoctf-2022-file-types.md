---
title: "picoCTF (2022) — File Types (Nested Archive Triage)"
description: "Peeling through 10+ nested Linux archive formats (shar, ar, cpio, bzip2, gzip, lzip, lz4, lzma, lzop, xz) using file magic inspection."
pubDate: "2024-05-04"
slug: "picoctf-2022-file-types"
category: "Forensics"
series: "picoctf"
seriesOrder: 70
difficulty: "Beginner"
tags: ["picoctf", "forensics", "linux", "bash-cli", "encoding", "threat-hunting"]
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **File Types** hands you a `Flag.pdf` that isn't a PDF at all — it's a Russian nesting doll of classic Unix archive and compression formats!

![Suisei Focus](/assets/images/picoctf/suisei-5.gif)

## Golden Rule: Always Trust `file`, Never the Extension

```bash
# Inspect true file magic at each step
file Flag.pdf
# Output: shell archive text -> run with sh Flag.pdf in a clean scratch folder!
```

Each layer reveals the next compression tool (`ar x`, `cpio -idv`, `bunzip2`, `gunzip`, `lzip -d`, `lz4 -d`, `unlzma`, `lzop -d`, `unxz`) until the innermost ASCII hex file appears — decode it cleanly with `xxd -r -p flag` to read the flag!

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
