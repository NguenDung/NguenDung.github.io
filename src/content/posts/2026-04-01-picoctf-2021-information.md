---
title: "picoCTF 2021 — Information"
description: "Digital forensics walkthrough for picoCTF 2021 Information: inspecting JPEG XMP License metadata with exiftool and decoding Base64."
pubDate: "2026-01-29"
slug: "picoctf-2021-information"
category: "Forensics"
series: "picoctf"
seriesOrder: 21
difficulty: "Beginner"
tags: ["picoctf", "forensics", "steganography", "encoding"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2021 — Information

Halloo **SuiiKawaii** dessu!! Time for a classic metadata warm-up: **picoCTF 2021 — Information**! Never ignore non-visual EXIF/XMP headers in JPEG files.

![Suisei](/assets/images/picoctf/suisei-1.gif)

## Task

You download `cat.jpg`. Visually it is just an ordinary photo of a cat, yet the challenge hints that "files can always be changed in a secret way."

---

## A little bit of Theory

- JPEG images store EXIF and XMP metadata fields such as `Author`, `Copyright`, `Comment`, and `License`.
- `exiftool` dumps every metadata tag cleanly without altering the image.
- Seeing trailing `=` padding and `cGljb0NURnt` is a quick signal for Base64-encoded `picoCTF{...}`.

---

## Solution

### 1. Inspect metadata with `exiftool`

```bash
exiftool cat.jpg
# License                         : cGljb0NURnt0aGVfbTN0YWRhdGFfMXNfbW9kaWZpZWR9
```

### 2. Decode the `License` field

```bash
exiftool -s3 -License cat.jpg | base64 -d
echo ""
# picoCTF{the_m3tadata_1s_modified}
```

---

## Troubleshooting & Defense

- No `exiftool` installed? Run `strings cat.jpg | grep -i license` to pull the raw XMP XML tag.
- Privacy habit: scrub EXIF/XMP fields via `exiftool -all= img.jpg` before sharing personal photos online.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
