---
title: "picoCTF 2024 — Secret of the Polyglot"
description: "Step-by-step forensics walkthrough for picoCTF 2024 Secret of the Polyglot: inspecting PNG/PDF magic bytes and extracting both halves of the hidden flag."
pubDate: "2025-09-04"
slug: "picoctf-2024-secret-of-the-polyglot"
category: "Forensics"
series: "picoctf"
seriesOrder: 1
difficulty: "Beginner"
tags: ["picoctf", "forensics", "polyglot", "ctf", "ssh", "steganography"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 5
---

# picoCTF 2024 — Secret of the Polyglot

A triage ticket lands in the queue with a single attachment named `flag2of2-final.pdf`, and two standard tools immediately disagree on what it is: the desktop PDF reader opens a valid document, while `file` insists it is a 50x50 RGBA PNG image. That contradiction is the heart of **picoCTF 2024 — Secret of the Polyglot**—not a corrupted header, but a byte stream deliberately crafted to satisfy two incompatible file-format specifications at once.

![Suisei Forensics](/assets/images/picoctf/suisei-7.gif)

## The Prompt & Artifact

> *"The Network Operations Center (NOC) of your local institution picked up a suspicious file, they're getting conflicting information on what type of file it is. They've brought you in as an external expert to examine the file."*

The challenge provides one artifact, `flag2of2-final.pdf`. Opening it in a document viewer reveals only the second half of the flag, which raises an immediate parser question: where does the first half live, and how does the same file stay valid for both a document renderer and an image decoder?

---

## Why One Byte Stream Parses Two Ways

A **polyglot file** exploits asymmetries in how different specifications anchor their headers, validate boundaries, and tolerate trailing or leading bytes. PNG and PDF happen to pair together cleanly because one anchors strictly at offset `0x00` while the other searches defensively from both ends of the file:

- **PNG is strict at the start and stops at `IEND`:** Every PNG decoder expects the exact 8-byte signature `89 50 4E 47 0D 0A 1A 0A` at byte `0`. From there it walks length-prefixed chunks (`IHDR`, `IDAT`, optional ancillary chunks) verified by CRC-32 checksums, and halts parsing as soon as it consumes the 12-byte `IEND` chunk. Bytes appended after `IEND` are simply never read by compliant decoders like `libpng`.
- **PDF scans for its header and anchors at the trailer:** Under the PDF specification (ISO 32000), a conforming reader does not require `%PDF-1.x` at offset `0`; implementations commonly scan the first **1024 bytes** for the `%PDF-` marker (or read embedded streams) and locate the cross-reference table by scanning backward from the end of the file for `%%EOF` and `startxref`.

When a small PNG sits at offset `0x00`—or when a PDF object is packed inside an uncompressed ancillary chunk or immediately after `IEND`—both parsers find valid syntax in the exact same file:

```text
Offset 0x00
+-------------------------------------------------------------------+
| 89 50 4E 47 0D 0A 1A 0A  |  IHDR  |  IDAT (image pixels)  |  IEND |  <-- PNG parser stops here
+-------------------------------------------------------------------+
| %PDF-1.x ... (within first 1024 bytes, or post-IEND)              |
| obj / stream / text contents  -->  xref  -->  startxref  --> %%EOF|  <-- PDF reader scans from here
+-------------------------------------------------------------------+
```

Because OS shells and MIME sniffers often trust the `.pdf` extension while `libmagic` trusts offset `0x00`, every tool along the inspection pipeline reports a different answer.

---

## Dual-Layer Triage in the Terminal

In digital forensics, never let a filename extension dictate how you inspect an artifact. Start by comparing raw bytes, chunk integrity, and embedded signatures side by side:

```bash
file flag2of2-final.pdf
# flag2of2-final.pdf: PNG image data, 50 x 50, 8-bit/color RGBA, non-interlaced

xxd flag2of2-final.pdf | head -n 5
# 00000000: 8950 4e47 0d0a 1a0a 0000 000d 4948 4452  .PNG........IHDR
```

The first eight bytes confirm an authentic PNG header (`89 50 4E 47 0D 0A 1A 0A`). Next, validate PNG chunk structure and scan the rest of the byte stream for secondary headers:

```bash
pngcheck -v flag2of2-final.pdf
binwalk flag2of2-final.pdf
# DECIMAL       HEXADECIMAL     DESCRIPTION
# 0             0x0             PNG image, 50 x 50, 8-bit/color RGBA
# ...           ...             PDF document, version: "1.x"
```

Now extract each representation independently so neither viewer hides the other:

1. **Extract the PDF text layer (Part 2):** Use `pdftotext` (from `poppler-utils`) or `qpdf --check` to inspect the document layer without relying on GUI rendering:

   ```bash
   pdftotext flag2of2-final.pdf -
   # 1n_pn9_&_pdf_...}
   ```

2. **Render the PNG image layer (Part 1):** Desktop image viewers and browsers frequently dispatch by extension rather than sniffing magic bytes. Copying the file to a `.png` extension forces image decoders to render the `IDAT` pixel grid directly:

   ```bash
   cp flag2of2-final.pdf flag1of2.png
   xdg-open flag1of2.png
   ```

   Looking at the rendered 50x50 image reveals the opening half (`picoCTF{...`) drawn as pixels. Combining the PNG half with the `pdftotext` output gives the complete flag.

---

## Subtle Parser Quirks & Upload Pipeline Defense

Polyglots are far more than a CTF party trick. Attackers routinely use **GIFAR** (GIF + JAR), **PNG/HTML**, and **JPEG/PDF** hybrids to slip past naive upload filters or host active scripts on trusted image CDNs. Even in this challenge, you can run into subtle inspection failures:

- **Strict vs. lenient PDF parsers:** Some command-line utilities (`qpdf`, `mutool`) warn when garbage precedes `%PDF-1.x`, whereas browser PDFium and Adobe Reader silently skip pre-header bytes. If `pdftotext` ever fails on a polyglot, locate the `%PDF-` offset with `grep -boa '%PDF-'` and slice the file from that offset with `dd` or Python.
- **Headless or SSH environments:** If you have no GUI session for `xdg-open`, check `exiftool` for metadata hints, inspect chunks with `python3` + `PIL.Image`, or convert/upscale the 50x50 image to inspect it cleanly.
- **Why magic-byte checks fail in production:** An allowlist that only inspects the first 8 bytes (`89 50 4E 47...`) declares a PNG/PDF polyglot "safe image," while a downstream PDF service or browser still executes the second payload.

Effective upload hardening neutralizes polyglots structurally rather than trusting headers:
- **Re-encode untrusted images** server-side (for example via Pillow or `libvips`) into a fresh canvas, stripping trailing post-`IEND` bytes and unapproved ancillary chunks.
- **Serve user uploads from an isolated origin** with `Content-Type` pinned explicitly and `X-Content-Type-Options: nosniff` enforced so browsers cannot MIME-sniff an image into HTML or PDF.
- **Flag offset anomalies in detection pipelines:** A lightweight YARA rule checking for `%PDF-` or `PK\x03\x04` inside files starting with PNG/JPEG magic catches dual-format uploads at ingestion time.

---

## Closing Notes

Once you stop treating a file extension as ground truth and look at how parsers walk offsets, polyglots turn from magic tricks into predictable byte layouts.

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
