---
title: "picoCTF 2023 — Hideme"
description: "Digital forensics walkthrough for picoCTF 2023 Hideme: spotting an embedded ZIP archive appended after a PNG IEND trailer and carving it out with binwalk."
pubDate: "2025-11-11"
slug: "picoctf-2023-hideme"
category: "Forensics"
series: "picoctf"
seriesOrder: 10
difficulty: "Beginner"
tags: ["picoctf", "forensics", "polyglot", "bash-cli", "recon", "steganography"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2023 — Hideme

Halloo **SuiiKawaii** dessu!! Time for classic file carving in **picoCTF 2023 — Hideme**! Whenever an image file looks suspiciously larger than its dimensions warrant, always check what's hiding *after* the end-of-image marker!

![Suisei Maid](/assets/images/linux/suimaid.gif)

## Task

> *"Every file gets a flag. The SOC analyst saw one image been sent back and forth between two people. They decided to investigate and found out that there was more than what meets the eye here."*

You receive a single PNG file: **`flag.png`**.

---

## A little bit of Theory

A valid PNG file terminates cleanly at its **`IEND`** chunk (`49 45 4E 44 AE 42 60 82`). Most image viewers stop parsing immediately once they reach `IEND` — meaning extra bytes appended afterwards (such as an entire `.zip` archive starting with magic bytes `50 4B 03 04`, i.e., `PK..`) remain completely invisible to the eye!

Tools like **`binwalk`** scan every byte offset inside a file for known file signatures and carve out embedded archives automatically.

---

## Solution

### 1. Scan `flag.png` with `binwalk`

```bash
file flag.png
# flag.png: PNG image data, 512 x 504, 8-bit/color RGBA

binwalk flag.png
# DECIMAL       HEXADECIMAL     DESCRIPTION
# 0             0x0             PNG image, 512 x 504, 8-bit/color RGBA
# 41            0x29            Zlib compressed data, compressed
# 39739         0x9B3B          Zip archive data, at least v1.0 to extract, name: secret/
# 39804         0x9B7C          Zip archive data, at least v2.0 to extract, name: secret/flag.png
```

Jackpot!! At offset `0x9B3B` right after the PNG trailer sits a hidden ZIP containing `secret/flag.png`!

### 2. Carve and extract the embedded archive

```bash
binwalk -e flag.png
ls -la _flag.png.extracted/secret/
# flag.png
```

*(You can even run `unzip flag.png` directly — `unzip` skips leading non-ZIP bytes automatically!)*

### 3. Open the carved image

Open `_flag.png.extracted/secret/flag.png` in your image viewer — the full `picoCTF{Hiddinng_An_imag3_within_@...}` flag is displayed right across the image!

---

## Troubleshooting & Defense

- **`binwalk -e` didn't extract the folder?** Try `unzip flag.png` or `foremost -i flag.png -o carved_out`.
- **Real-world Forensics Takeaway:** Appending archives to images is a classic low-tech data exfiltration / stego trick. Automated DLP pipelines detect it easily by comparing expected PNG `IEND` offsets against actual file size!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
