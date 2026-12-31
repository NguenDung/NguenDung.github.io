---
title: "CTF Field Lab — Image & Audio Stego Triage: exiftool, pngcheck & Spectrograms"
description: "Structured checklist for PNG, JPEG, WAV, and PDF forensic triage — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-08-20"
slug: "ctf-lab-steganography-triage-exiftool-zsteg-png"
category: "Forensics"
series: "ctf-labs"
seriesOrder: 15
difficulty: "Beginner"
tags: ["ctf-labs", "forensics", "steganography", "polyglot"]
officialUrl: "https://ctftime.org/"
featured: false
comments: true
readingTime: 4
---

Konmachi! **SuiiKawaii** here! ☄️✨ Steganography challenges get a bad reputation when players skip straight to brute-forcing `steghide` with `rockyou.txt` on every image they see. In reality, 90% of CTF stego and polyglot artifacts yield quickly when you inspect media files **layer by layer**—starting at container metadata, moving through chunk structure, and only then checking bit planes or audio spectrograms.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## A Four-Layer Stego Triage Workflow

Treating media files as structured binary containers saves huge amounts of time. Work outward-in:

1. **Container & metadata:** Magic bytes, EXIF/XMP comments, trailing data past EOF (`IEND` or `EOI`), and embedded ZIP/PDF polyglots.
2. **Format structure:** PNG chunk order, CRC mismatches, and tampered `IHDR` canvas dimensions.
3. **Spatial/bit-plane:** Least Significant Bit (LSB) channels in lossless formats (PNG, BMP, WAV).
4. **Frequency/transform domain:** Audio spectrograms (STFT) and JPEG DCT coefficient embeds (`steghide`, `outguess`).

---

## Layer 1: Metadata, Magic Bytes & Trailing Polyglots

Never trust file extensions. Check true magic bytes with `file`, dump all metadata groups (including unknown or duplicate tags) with `exiftool -a -u -g1`, and scan offsets read-only with `binwalk`—avoiding `binwalk -e` blindly on untrusted files until you review what signatures exist.

```bash
file mystery.png
exiftool -a -u -g1 mystery.png | grep -iE 'comment|author|software|warning|description'
binwalk mystery.png

# Sample output:
# mystery.png: PNG image data, 800 x 450, 8-bit/color RGBA, non-interlaced
# Comment                         : Q2hlY2sgdGhlIElFTkQgY2h1bms=
# DECIMAL       HEXADECIMAL     DESCRIPTION
# --------------------------------------------------------------------------------
# 0             0x0             PNG image, 800 x 450, 8-bit/color RGBA, non-interlaced
# 91            0x5B            Zlib compressed data, default compression
# 412890        0x64CDA         Zip archive data, at least v2.0 to extract, name: note.txt
```

Here, two clues popped in under a second: a base64 `Comment` tag (`Check the IEND chunk`) and an appended ZIP polyglot sitting right after the PNG `IEND` footer (`49 45 4E 44 AE 42 60 82`). Carve the ZIP cleanly with `dd` using the exact decimal offset (`412890`) rather than letting automated extractors overwrite local paths.

---

## Layer 2: PNG Chunk Integrity & LSB Bit-Plane Inspection

PNG files consist of sequential tagged chunks (`IHDR`, `PLTE`, `IDAT`, `IEND`, plus optional ancillary chunks like `tEXt` or `zTXt`). `pngcheck` verifies every chunk length and CRC32 checksum—catching both hidden text chunks and classic "cropped height" tricks where an author lowers the `IHDR` height so a viewer hides the bottom half of the image without breaking `IDAT` decompression.

```bash
pngcheck -vtp7 mystery.png | head -n 20
zsteg -a mystery.png | head -n 15

# Sample output:
# File: mystery.png (413210 bytes)
#   chunk IHDR at offset 0x0000c, length 13
#     800 x 450 image, 32-bit RGB+alpha, non-interlaced
#   chunk tEXt at offset 0x00025, length 37, keyword: Comment
#     Q2hlY2sgdGhlIElFTkQgY2h1bms=
#   chunk IDAT at offset 0x00056, length 65536
#     zlib: deflated, 32K window, default compression
#   ADDITIONAL DATA after IEND chunk (320 bytes)
# b1,rgb,lsb,xy       .. text: "flag{lsb_rgb_interleaved}"
```

For lossless RGB/RGBA PNGs and BMPs, `zsteg -a` sweeps common bit-orderings (`b1`, `b2`, `rgb`, `bgr`, `xy`, `yx`) automatically. Just remember that `zsteg` skips lossy JPEGs because JPEG recompression destroys raw spatial LSBs.

---

## Layer 3: Audio Spectrograms & PCM LSB Extraction

When a challenge hands you a `.wav` or `.flac` file containing eerie buzzes or high-pitched chirps, render a spectrogram before writing custom decoders. Both `sox` and `ffmpeg` generate crisp frequency-vs-time plots from the CLI:

```bash
sox signal.wav -n spectrogram -x 1600 -y 600 -o spectrogram.png
# Alternative with ffmpeg if sox is unavailable:
ffmpeg -v error -i signal.wav -lavfi showspectrumpic=s=1600x600:legend=1 ffmpeg_spec.png
```

If the spectrogram shows clean speech or music with no visual text, inspect the raw PCM sample LSBs using Python's standard-library `wave` module—no external DSP heavyweights needed:

```python
import wave

with wave.open("signal.wav", "rb") as w:
    raw = w.readframes(w.getnframes())

# Extract 1 LSB per byte and pack MSB-first into ASCII bytes
bits = "".join(str(b & 1) for b in raw[:4096])
decoded = bytes(int(bits[i:i + 8], 2) for i in range(0, len(bits) - 7, 8))
print(decoded[:64])
```

---

## Layer 4: JPEG DCT Stego & Defensive Upload Sanitization

On JPEGs, inspect trailing bytes past the `FF D9` End-Of-Image marker (`xxd` or `binwalk`), and check classic DCT embedding signatures with `steghide info photo.jpg`.

From a blue-team perspective, stego and polyglot files pose a real risk in user-upload pipelines (for example, hiding malicious JS/ZIP payloads inside valid PNG/GIF headers to bypass naive extension checks). Production services neutralize both hidden metadata and polyglot payloads by **decoding and re-encoding** every uploaded image server-side inside an isolated worker (via `libvips` or `Pillow`), discarding all EXIF/ancillary chunks and trailing bytes while enforcing strict pixel-dimension caps against decompression bombs.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
