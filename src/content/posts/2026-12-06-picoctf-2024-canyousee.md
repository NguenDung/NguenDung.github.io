---
title: "picoCTF 2024 — CanYouSee"
description: "Digital forensics walkthrough for picoCTF 2024 CanYouSee: extracting hidden EXIF image metadata with exiftool and decoding the Base64 Attribution URL."
pubDate: "2025-10-17"
slug: "picoctf-2024-canyousee"
category: "Forensics"
series: "picoctf"
seriesOrder: 7
difficulty: "Beginner"
tags: ["picoctf", "forensics", "encoding", "bash-cli", "recon", "steganography"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2024 — CanYouSee

Halloo **SuiiKawaii** dessu!! Back in our Forensics notebook with **picoCTF 2024 — CanYouSee**: a super clean reminder of how much hidden information rides silently inside ordinary JPEG metadata!

![Suisei Cinema](/assets/images/picoctf/suisei-8.gif)

## Task

> *"How about some hide and seek? Download this file and find the flag."*

You download **`unknown.zip`**, which unpacks into a single photograph named **`ukn_reality.jpg`**. Looking at the image visually reveals nothing suspicious — so let's inspect everything underneath the pixels.

---

## A little bit of Theory

JPEG and PNG files contain structured metadata blocks alongside compressed pixel data:
- **EXIF** (camera model, shutter speed, timestamps, GPS coordinates)
- **XMP / IPTC** (author, copyright, license links, `Attribution URL`, custom comments)

In CTF Forensics (and real-world OSINT!), **metadata inspection (`exiftool`)** is always step #1 right after `file`, because attackers or challenge authors frequently hide encoded clues in non-visual tags.

---

## Solution

### 1. Unzip and inspect the artifact

```bash
unzip unknown.zip
file ukn_reality.jpg
# ukn_reality.jpg: JPEG image data, JFIF standard 1.01, ...
```

### 2. Dump all EXIF / XMP fields with `exiftool`

```bash
exiftool ukn_reality.jpg
```

Scan the output carefully — right near the bottom under XMP tags, one field jumps out immediately:

```text
Attribution URL                 : cGljb0NURntNRTc0RDQ3QV9ISUREM05f...==
```

Notice the trailing `=` padding and the `cGljb0NURnt` prefix — whenever you see `cGljb0NURnt` in a CTF, that's **`picoCTF{`** encoded in **Base64**!

### 3. Decode in a single clean pipeline

```bash
exiftool -s3 -AttributionURL ukn_reality.jpg | base64 -d
echo ""
```

Or copy the field directly:

```bash
echo "cGljb0NURnt..." | base64 -d
# picoCTF{ME74D47A_HIDD3N_...}
```

---

## Troubleshooting & Defense

- **`exiftool` not installed?** On Ubuntu/Debian/WSL install it via `sudo apt install libimage-exiftool-perl`. If you only have coreutils, `strings ukn_reality.jpg | grep -i attribution` also exposes the raw XMP XML block!
- **Real-world Privacy Tip:** Before uploading personal photos to public websites or blogs, strip EXIF/GPS/device metadata using `exiftool -all= photo.jpg` so you never leak home coordinates or software versions accidentally.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
