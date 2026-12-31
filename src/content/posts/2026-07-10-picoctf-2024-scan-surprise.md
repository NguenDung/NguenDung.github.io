---
title: "picoCTF 2024 — Scan Surprise"
description: "Digital forensics walkthrough for picoCTF 2024 Scan Surprise: extracting a nested QR code from an archive and decoding it directly in Linux via zbarimg."
pubDate: "2025-12-11"
slug: "picoctf-2024-scan-surprise"
category: "Forensics"
series: "picoctf"
seriesOrder: 8
difficulty: "Beginner"
tags: ["picoctf", "forensics", "bash-cli", "encoding", "ctf", "phishing", "ssh"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 4
---

# picoCTF 2024 — Scan Surprise

Halloo **SuiiKawaii** here! 👋✨ Today's walkthrough covers **picoCTF 2024 — Scan Surprise**, a crisp forensics challenge where the flag is tucked inside a QR image buried in a nested archive. Instead of pulling out a phone camera—which is awkward over SSH and risky on untrusted images—we will inspect the archive safely and decode the matrix straight from the Linux terminal.

![Suisei](/assets/images/picoctf/suisei-3.gif)

---

## Challenge Context & Safe Archive Triage

The challenge prompt gives us `challenge.zip`:

> *"I've gotten bored of handing out flags as text. Wouldn't it be cool if they were an image instead?"*

Whenever you receive an unknown `.zip` file during forensics or incident response, list its contents *before* extracting so you immediately spot nested directory trees, unexpected symlinks, decompression bombs, or Zip Slip path-traversal entries (`../../`).

```bash
$ unzip -l challenge.zip
Archive:  challenge.zip
  Length      Date    Time    Name
---------  ---------- -----   ----
        0  2024-03-12 04:18   home/
        0  2024-03-12 04:18   home/ctf-player/
        0  2024-03-12 04:18   home/ctf-player/drop-in/
     1042  2024-03-12 04:18   home/ctf-player/drop-in/flag.png
---------  ---------- -----   ----
     1042                     4 files

$ unzip -q challenge.zip
$ file home/ctf-player/drop-in/flag.png
home/ctf-player/drop-in/flag.png: PNG image data, 290 x 290, 1-bit colormap, non-interlaced
```

A `1042`-byte, `290 x 290`, 1-bit PNG tells us right away that this is a clean black-and-white graphic with no heavy EXIF metadata or hidden trailing archive appended after the `IEND` chunk.

---

## How QR Decoding Works Without a Camera

A **QR (Quick Response) code** packs numeric, alphanumeric, or 8-bit UTF-8 byte streams into a 2D square module grid anchored by three corner finder patterns, timing tracks, format information (mask pattern + error-correction level), and Reed–Solomon error-correction codewords (levels L, M, Q, and H recovering roughly 7% to 30% damaged modules).

Because `flag.png` is already a lossless raster image, optical scanning via a phone camera adds nothing except perspective skew and glare—and worse, modern mobile camera apps automatically prompt to open embedded URLs. Terminal decoders parse the raw pixel matrix deterministically and print the underlying byte string without ever triggering a browser or network lookup.

---

## Terminal & Python Decoding

### Method 1: `zbarimg` (`zbar-tools`)

On Debian, Ubuntu, or Kali, install `zbar-tools` (`sudo apt update && sudo apt install -y zbar-tools`) and inspect both the detected symbology and raw payload:

```bash
$ zbarimg home/ctf-player/drop-in/flag.png
QR-Code:picoCTF{p33k_@_b00_d4f92a1e}
scanned 1 barcode symbols from 1 images in 0.01 seconds

$ zbarimg --raw -q home/ctf-player/drop-in/flag.png
picoCTF{p33k_@_b00_d4f92a1e}
```

Passing `--raw -q` strips the `QR-Code:` prefix and timing summary, which makes `zbarimg` easy to chain inside automated triage scripts or batch folder scans (`find . -name '*.png' -exec zbarimg --raw -q {} +`).

### Method 2: Python (`pyzbar` with Inversion & OpenCV Fallback)

When working inside an isolated Python virtualenv without `zbar-tools` on `PATH`—or when a QR code uses inverted white-on-black modules from a dark-mode screenshot—`Pillow` + `pyzbar` handles grayscale normalization and polarity inversion cleanly:

```python
from PIL import Image, ImageOps
from pyzbar.pyzbar import decode

img = Image.open("home/ctf-player/drop-in/flag.png").convert("L")
results = decode(img) or decode(ImageOps.invert(img))

if not results:
    raise SystemExit("[-] No QR symbol detected (check quiet zone padding or blur)")

for symbol in results:
    payload = symbol.data.decode("utf-8", errors="replace")
    print(f"[{symbol.type}] polygon={len(symbol.polygon)}pts -> {payload}")
```

Running the script verifies both the decoded payload and the 4-corner bounding polygon:

```bash
$ python3 decode_qr.py
[QRCODE] polygon=4pts -> picoCTF{p33k_@_b00_d4f92a1e}
```

Notice the error message about **quiet zone padding**: the QR specification requires a blank margin of at least 4 modules around all four sides of the matrix. If a cropped screenshot ever fails to decode in `zbarimg` or `pyzbar`, adding a white border with `ImageOps.expand(img, border=32, fill=255)` almost always fixes detection immediately.

---

## Defensive Note: Quishing (QR Phishing) Triage

In real-world SOC investigations, QR codes are heavily abused for **Quishing**—embedding credential-harvesting URLs, malicious `.apk` downloaders, or OAuth device-code links inside PDFs and PNG email attachments so text-based Secure Email Gateways cannot inspect the URL string.

When triaging a suspicious QR attachment:
1. Extract the image inside an isolated container or analysis VM—never scan it on a corporate or personal smartphone.
2. Decode it strictly to text with `zbarimg --raw -q` so no link preview or redirect fires automatically.
3. Defang and inspect the full destination URL (scheme, punycode/homoglyph domains, and open-redirect query parameters) before blocking IOCs or submitting to a sandbox.

Thanks for reading! — **Otsumachi!!** 💙☄️✨

![Suisei Wave](/assets/images/advice/suihi.gif)
