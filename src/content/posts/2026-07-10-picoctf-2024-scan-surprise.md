---
title: "picoCTF 2024 — Scan Surprise"
description: "Digital forensics walkthrough for picoCTF 2024 Scan Surprise: extracting a nested QR code from an archive and decoding it directly in Linux via zbarimg."
pubDate: "2025-11-03"
slug: "picoctf-2024-scan-surprise"
category: "Forensics"
series: "picoctf"
seriesOrder: 9
difficulty: "Beginner"
tags: ["picoctf", "forensics", "bash-cli", "encoding", "ctf", "phishing", "ssh"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2024 — Scan Surprise

Halloo **SuiiKawaii** dessu!! Today we're solving a quick, super handy **picoCTF 2024** Forensics challenge — **Scan Surprise** — where we decode a QR image straight from the terminal without ever pulling out our phone!

![Suisei Wave](/assets/images/advice/suihi.gif)

## Task

> *"I've gotten bored of handing out flags as text. Wouldn't it be cool if they were an image instead?"*

Downloading and extracting `challenge.zip` drops a nested directory (`home/ctf-player/drop-in/`) containing **`flag.png`** — a clean black-and-white QR code.

---

## A little bit of Theory

A **QR (Quick Response) code** encodes arbitrary UTF-8/ASCII text inside a 2D matrix with built-in Reed–Solomon error correction. In headless Linux/SSH CTF environments, instead of copying images to a phone camera, you can decode barcodes and QR codes directly from the command line using **`zbar-tools` (`zbarimg`)** or Python (`pyzbar` / `opencv-python`).

---

## Solution

### 1. Unpack the archive and locate the image

```bash
unzip challenge.zip
find . -type f -name "*.png"
# ./home/ctf-player/drop-in/flag.png
```

### 2. Decode the QR code from the terminal

Install `zbar-tools` if you don't have it yet (`sudo apt install zbar-tools`), then run `zbarimg`:

```bash
zbarimg --raw ./home/ctf-player/drop-in/flag.png
# picoCTF{p33k_@_b00_...}
```

Prefer Python? You can also decode it in a quick script:

```python
from PIL import Image
from pyzbar.pyzbar import decode

img = Image.open("home/ctf-player/drop-in/flag.png")
for obj in decode(img):
    print(obj.data.decode())
```

---

## Troubleshooting & Defense

- **Command not found for `zbarimg`?** Run `sudo apt update && sudo apt install zbar-tools`, or inspect the image locally via `explorer.exe .` (WSL) / `xdg-open`.
- **Real-world Security Note:** Never blindly open URLs embedded inside unknown QR codes ("Quishing" / QR phishing). Always decode with `zbarimg --raw` first to inspect the raw string safely!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
