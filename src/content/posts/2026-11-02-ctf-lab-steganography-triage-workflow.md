---
title: "CTF Field Lab — Image & Audio Steganography Triage Checklist"
description: "Structured forensics checklist for CTF stego challenges: mapping file, exiftool, strings, binwalk, zsteg, steghide, and spectrogram checks by file type."
pubDate: "2025-11-30"
slug: "ctf-lab-steganography-triage-workflow"
category: "Forensics"
series: "ctf-labs"
seriesOrder: 2
difficulty: "Beginner"
tags: ["ctf-labs", "forensics", "steganography", "bash-cli", "threat-hunting", "polyglot"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 4
---

# CTF Field Lab — Image & Audio Steganography Triage Checklist

Halloo **SuiiKawaii** dessu!! Stop guessing random stego tools! Here is the exact **format-aware steganography triage order** I run on every CTF media artifact.

![Suisei](/assets/images/binary/sui.gif)

## Task

Select the right forensics inspection tools automatically based on whether the artifact is PNG, JPEG, BMP, WAV, or PDF.

---

## A little bit of Theory

- **Lossless formats (PNG / BMP):** Support LSB bit-plane encoding (`zsteg`), ancillary chunks (`pngcheck -v`), and appended archives (`binwalk`).
- **Lossy formats (JPEG):** DCT coefficient stego (`steghide`), EXIF/XMP comments (`exiftool`), and trailing bytes after `FF D9`.
- **Audio (WAV / MP3):** Spectral hidden text (Sonic Visualiser / Audacity Spectrogram) and DTMF/Morse tones.

---

## Solution

```bash
# Universal 15-second media triage script:
FILE="$1"
file "$FILE"
exiftool "$FILE"
binwalk "$FILE"
strings -n 6 "$FILE" | grep -iE "flag|ctf|pass|http|base64" | head -n 20

# PNG/BMP -> run zsteg:
[[ "$FILE" == *.png || "$FILE" == *.bmp ]] && zsteg "$FILE"
# JPEG -> check empty-passphrase steghide:
[[ "$FILE" == *.jpg || "$FILE" == *.jpeg ]] && steghide info "$FILE"
```

---

## Troubleshooting & Defense

- Also check PNG image height/width corruption (`IHDR` chunk) with `pngcheck -v` when an image looks mysteriously cropped!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
