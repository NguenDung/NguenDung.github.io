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
readingTime: 3
---

# picoCTF 2024 — Secret of the Polyglot

Halloo **SuiiKawaii** dessu!! Today we're kicking off our **picoCTF** forensics notes with a super clever warm-up from picoCTF 2024: **Secret of the Polyglot**!

![Suisei Forensics](/assets/images/picoctf/suisei-2.gif)

## Task

> *"The Network Operations Center (NOC) of your local institution picked up a suspicious file, they're getting conflicting information on what type of file it is. They've brought you in as an external expert to examine the file."*

You are given a single downloadable artifact: **`flag2of2-final.pdf`**. Opening it normally only gives you **half** of the flag — where is the other half hiding?

---

## A little bit of Theory

A **polyglot file** is a single file engineered to be **valid in two or more file formats simultaneously**.

Why does a **PNG + PDF** polyglot work?
- **PNG parsers** strictly require the 8-byte PNG signature at offset `0x00`:
  `89 50 4E 47 0D 0A 1A 0A` (`.PNG....`) and stop reading once they hit the `IEND` chunk.
- **PDF viewers** are intentionally lenient: the PDF specification allows `%PDF-1.x` to appear anywhere within the first **1024 bytes** of a file (or embedded inside an ancillary PNG chunk), ignoring preceding image bytes!

Because different tools inspect either the **filename extension** or the **magic bytes**, a single file can render as a PDF document in a PDF viewer **and** as a picture in an image viewer!

---

## Solution

### 1. Inspect the file type and magic bytes

Never trust a file extension in Digital Forensics! Always start with `file`, `xxd`, and `binwalk`:

```bash
file flag2of2-final.pdf
# flag2of2-final.pdf: PNG image data, 50 x 50, 8-bit/color RGBA, non-interlaced
```

Check the raw header bytes with `xxd`:

```bash
xxd flag2of2-final.pdf | head -n 5
# 00000000: 8950 4e47 0d0a 1a0a 0000 000d 4948 4452  .PNG........IHDR
```

Boom — despite ending in `.pdf`, its magic bytes start with **`89 50 4E 47`** (`PNG`)!

### 2. Read the PDF layer (Part 2 of the flag)

Open `flag2of2-final.pdf` in a PDF viewer or extract its text directly in the terminal using `pdftotext` / `strings`:

```bash
pdftotext flag2of2-final.pdf -
# 1n_pn9_&_pdf_...}
```

That gives us the **second half** of the flag! Notice the filename hint `flag2of2-final.pdf` confirms there is a first half hidden in the other format.

### 3. Inspect the PNG layer (Part 1 of the flag)

Copy the exact same file with a `.png` extension so your image viewer interprets it as a PNG:

```bash
cp flag2of2-final.pdf flag1of2.png
xdg-open flag1of2.png
```

When rendered as a PNG image, the first half of the flag (`picoCTF{f1u3n7_...`) is drawn right inside the picture! You can also double-check embedded structures with `binwalk`:

```bash
binwalk flag2of2-final.pdf
# DECIMAL       HEXADECIMAL     DESCRIPTION
# 0             0x0             PNG image, 50 x 50, 8-bit/color RGBA
# ...           ...             PDF document, version: "1.x"
```

### 4. Combine both halves

Concatenate the text shown in the PNG image (Part 1) with the text extracted from the PDF document (Part 2) to assemble the complete `picoCTF{...}` flag!

---

## Troubleshooting & Defense

- **Image viewer refuses `.pdf`?** Always rename or `cp` to `.png` — many GUI viewers dispatch purely by extension.
- **No GUI in WSL/SSH?** Run `binwalk -e` or inspect with `exiftool` and view the image via Windows Explorer (`explorer.exe .`).
- **Real-world takeaway:** Security scanners that only verify the first 4–8 magic bytes can miss appended PDFs, ZIPs, or scripts. Defense-in-depth upload pipelines should **re-encode uploaded images** (e.g., via Pillow/Sharp) to strip all trailing/ancillary payloads.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
