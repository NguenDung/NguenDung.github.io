---
title: "picoCTF 2021 — Matryoshka Doll"
description: "File carving walkthrough for picoCTF 2021 Matryoshka Doll: recursively unpacking nested ZIP archives hidden inside PNG images using binwalk."
pubDate: "2026-03-23"
slug: "picoctf-2021-matryoshka-doll"
category: "Forensics"
series: "picoctf"
seriesOrder: 14
difficulty: "Beginner"
tags: ["picoctf", "forensics", "polyglot", "bash-cli"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! Just like Russian nesting dolls, **picoCTF 2021 — Matryoshka Doll** hides a PNG inside a ZIP inside another PNG, four layers deep. Today we will inspect the file signatures by hand, see *why* image viewers and archive tools both accept the exact same file, and peel every layer cleanly down to `flag.txt`.

![Suisei](/assets/images/picoctf/suisei-2.gif)

---

## Challenge Context

You download a single file named `dolls.jpg` alongside a hint referencing Matryoshka nesting dolls. Opening it in any normal image viewer renders an ordinary picture of a wooden doll — meaning the real payload is riding silently outside the decoded pixel stream.

---

## Initial Recon & Polyglot Mechanics

Rule #1 of CTF forensics: **never trust a file extension**. Always start with magic-byte identification (`file`), hex inspection around the image trailer, and signature scanning (`binwalk`):

```bash
$ file dolls.jpg
dolls.jpg: PNG image data, 594 x 1104, 8-bit/color RGBA, non-interlaced

$ binwalk dolls.jpg
DECIMAL       HEXADECIMAL     DESCRIPTION
--------------------------------------------------------------------------------
0             0x0             PNG image, 594 x 1104, 8-bit/color RGBA, non-interlaced
41            0x29            Zlib compressed data, best compression
272458        0x4284A         TIFF image data, big-endian, offset of first image directory: 8
272606        0x428DE         Zip archive data, at least v2.0 to extract, compressed size: 378946, uncompressed size: 383938, name: base_images/2_c.jpg
651700        0x9F1B4         End of Zip archive, footer length: 22
```

Two details immediately stand out:
1. Despite its `.jpg` filename, `dolls.jpg` starts with the 8-byte **PNG signature** (`89 50 4E 47 0D 0A 1A 0A`), not a JPEG SOI marker (`FF D8 FF`).
2. Right after the PNG `IEND` chunk (`49 45 4E 44 AE 42 60 82`) at offset `0x428DE` (decimal `272606`), there is an appended **ZIP archive** containing `base_images/2_c.jpg` (`PK\x03\x04` = `50 4B 03 04`).

Why doesn't concatenating a ZIP break the PNG? Because **PNG decoders** parse chunks sequentially from offset `0x00` and terminate the instant they read the `IEND` CRC trailer. Conversely, **ZIP tools** (`unzip`, `7z`) begin at the **end of the file**, scan backward for the End of Central Directory record (`PK\x05\x06`), and compute offsets relative to that archive structure — ignoring any leading image bytes in front. Confirming that boundary with `xxd` makes the polyglot structure crystal clear:

```bash
$ xxd -s 0x428d0 -l 32 dolls.jpg
000428d0: 0000 0000 4945 4e44 ae42 6082 504b 0304  ....IEND.B`.PK..
000428e0: 1400 0000 0800 ...                       .......
```

---

## Step-by-Step Extraction & Verification

### Method 1: Manual Layer-by-Layer Unpacking (`dd` / `unzip`)

Understanding the manual route pays off whenever `binwalk` encounters non-standard offsets, encrypted entries, or trailing garbage:

```bash
# Carve the exact ZIP payload starting at byte 272606 (optional when unzip handles offsets)
$ dd if=dolls.jpg of=layer1.zip bs=1 skip=272606 status=none
$ unzip -q layer1.zip -d layer1

# Peel layers 2, 3, and 4 sequentially
$ unzip -q layer1/base_images/2_c.jpg -d layer2
$ unzip -q layer2/base_images/3_c.jpg -d layer3
$ unzip -q layer3/base_images/4_c.jpg -d layer4

$ ls -la layer4/
flag.txt
$ cat layer4/flag.txt
picoCTF{...}
```

### Method 2: Recursive Extraction with `binwalk -eM`

If a challenge nests 50 dolls instead of 4, manual `unzip` becomes tedious fast. Passing `-e` (`--extract`) and `-M` (`--matryoshka`) instructs `binwalk` to recursively scan and unpack every newly extracted artifact automatically:

```bash
$ binwalk -eM dolls.jpg
$ find _dolls.jpg.extracted -type f | sort
_dolls.jpg.extracted/428DE.zip
_dolls.jpg.extracted/base_images/2_c.jpg
_dolls.jpg.extracted/base_images/_2_c.jpg.extracted/2D2FA.zip
_dolls.jpg.extracted/base_images/_2_c.jpg.extracted/base_images/3_c.jpg
_dolls.jpg.extracted/base_images/_2_c.jpg.extracted/base_images/_3_c.jpg.extracted/.../4_c.jpg
_dolls.jpg.extracted/.../flag.txt

$ find _dolls.jpg.extracted -name "flag.txt" -exec cat {} +
picoCTF{...}
```

*(Side note: notice the `TIFF image data` line `binwalk` printed at offset `0x4284A`? That is simply an embedded EXIF metadata chunk inside the PNG, not another hidden file.)*

---

## Blue-Team Takeaways & Hardening

Appended polyglots aren't just a CTF trick; malware droppers and exfiltration scripts abuse the exact same `image + archive` concatenation to bypass gateways that only inspect leading magic bytes (`libmagic`):

- **Never trust extension or header-only validation** on user-uploaded images (`image/png`, `image/jpeg`).
- **Apply Content Disarm & Reconstruction (CDR):** Decode uploaded images into raw pixel matrices and re-encode a clean PNG/JPEG server-side (e.g., with `Pillow` or `libvips`), which strips all trailing bytes past `IEND` or `EOI`.
- **Cap recursive extraction in scanners:** Whenever automating `binwalk` or archive unpackers against untrusted uploads, enforce strict recursion-depth and total-uncompressed-byte limits inside an isolated sandbox to prevent zip-bomb DoS.

---

## Thanks for reading!

Until next time — keep checking past `IEND` and stay curious — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
