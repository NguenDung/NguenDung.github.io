---
title: "picoCTF (2024) — Mob Psycho & Blast From The Past"
description: "Android APK archive inspection in Mob Psycho and EXIF/XMP/Samsung trailer timestamp metadata forensics in Blast From The Past."
pubDate: "2025-06-18"
slug: "picoctf-2024-mob-psycho-and-blast-from-the-past"
category: "Forensics"
series: "picoctf"
seriesOrder: 74
difficulty: "Intermediate"
tags: ["picoctf", "forensics", "steganography", "encoding", "mobile-security"]
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ Two crisp picoCTF 2024 forensics challenges covering **APK unpacking** and **image metadata consistency**.

![Suisei Focus](/assets/images/picoctf/suisei-2.gif)

## 1. Mob Psycho — Treating `.apk` as a ZIP Archive
Android `.apk` packages are standard ZIP archives — unpack and search immediately:
```bash
unzip mobpsycho.apk -d apk_out
find apk_out -iname "*flag*"
# Decode hex string inside res/color/flag.txt:
xxd -r -p apk_out/res/color/flag.txt
```

## 2. Blast From The Past — EXIF & Embedded Timestamp Forensics
Modifying visible EXIF tags with `exiftool -AllDates="1970:01:01 00:00:00.001"` isn't enough when cameras also append proprietary trailer metadata (like Samsung `TimeStamp` bytes at EOF)! Inspecting the raw file tail with `strings` / `xxd` reveals the hidden millisecond Unix epoch field so every timestamp matches cleanly.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
