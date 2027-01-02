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
readingTime: 5
---

# picoCTF 2024 — Scan Surprise

Imagine pulling a suspect `.zip` archive off a headless Linux server over SSH and finding a QR code inside. Reaching for your personal phone camera is not just awkward when you are working inside a terminal—it is actively dangerous if the matrix encodes an untrusted URI scheme or phishing redirect that your mobile OS tries to preview automatically. **picoCTF 2024 — Scan Surprise** uses a simple nested-archive QR image to reinforce a core analyst habit: inspect the archive safely, then decode the raster matrix deterministically offline.

![Suisei](/assets/images/formulaone/suipad.gif)

---

## Safe Archive Inspection Before Extraction

The challenge gives us `challenge.zip` with a playful prompt:

> *"I've gotten bored of handing out flags as text. Wouldn't it be cool if they were an image instead?"*

Before extracting any unfamiliar `.zip` file in an investigation or CTF, list its directory table first. That single command catches decompression bombs, symlinks pointing outside the working directory, and **Zip Slip** path-traversal entries (`../../`):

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

A `1042`-byte, `290 x 290`, 1-bit PNG tells us immediately what we are looking at: a pure two-color lossless bitmap with no room for multi-megabyte appended archives or hidden photographic EXIF blobs. Checking `pngcheck` or `exiftool` isn't even strictly necessary before running a barcode decoder, though `file` confirms the container header first.

---

## Anatomy of a QR Matrix (And Why Decoders Fail)

A **QR (Quick Response) code** is a structured 2D binary grid encoding numeric, alphanumeric, or 8-bit UTF-8 byte streams alongside Reed–Solomon error correction:

```text
+-----------------------------------+
|  [###] . . . | . | . . . . [###]  |  <- 4-module Quiet Zone (white border)
|  [###] Timing Track        [###]  |  <- Finder Patterns (3 corners)
|  -----------------------------    |
|  Format Info: ECC (L/M/Q/H) + Mask|  <- Bitmask prevents large uniform blocks
|  Data + Reed-Solomon ECC Codewords|  <- Recovers ~7% to ~30% damaged modules
|  [###] . . .       [o]            |  <- Alignment Pattern (version >= 2)
+-----------------------------------+
```

Three structural requirements matter in practice when terminal decoders succeed or fail:
- **Symbol version & encoding modes:** QR codes scale from Version 1 (`21 x 21` modules) up to Version 40 (`177 x 177` modules), choosing among Numeric, Alphanumeric, Byte (8-bit UTF-8), and Kanji modes. Mixed-case strings with braces like `picoCTF{...}` always require Byte mode, and this `290 x 290` PNG gives roughly 9–10 pixels per module—plenty of crisp edges for any decoder.
- **Mandatory 4-module quiet zone & masking:** Every QR reader requires a blank border of at least four module widths on all four sides, and applies one of 8 XOR bitmasks to prevent large solid blocks from confusing alignment tracking. Cropped screenshots that slice off the white border often fail to decode until you pad the margin back in.
- **Polarity, alpha channels, and zero auto-execution:** Standard QR readers expect dark modules on a light background. Dark-mode screenshots (white modules on black) or PNGs with transparent backgrounds rendered over a dark viewer frequently return zero symbols unless flattened onto white or inverted. Unlike smartphone cameras that aggressively offer to open `https://`, `upi://`, or custom app links, CLI decoders treat the decoded bitstream strictly as passive bytes.

---

## Deterministic Decoding with `zbarimg` & Python

### Method 1: `zbarimg` (`zbar-tools`)

On Debian, Ubuntu, or Kali, install `zbar-tools` (`sudo apt update && sudo apt install -y zbar-tools`) and parse the PNG straight to stdout:

```bash
$ zbarimg home/ctf-player/drop-in/flag.png
QR-Code:picoCTF{p33k_@_b00_d4f92a1e}
scanned 1 barcode symbols from 1 images in 0.01 seconds

$ zbarimg --raw -q home/ctf-player/drop-in/flag.png
picoCTF{p33k_@_b00_d4f92a1e}
```

Using `--raw -q` suppresses the `QR-Code:` symbology prefix and scan summary, making it clean to pipe into `grep`, `xclip`, or batch triage loops (`find . -name '*.png' -exec zbarimg --raw -q {} +`).

### Method 2: Python (`pyzbar` with Inversion & Quiet-Zone Recovery)

When `zbar-tools` isn't on `PATH`—or when a real-world screenshot has inverted colors, transparency, or a missing quiet zone—a small `Pillow` + `pyzbar` helper handles normalization reliably:

```python
from PIL import Image, ImageOps
from pyzbar.pyzbar import decode

raw_img = Image.open("home/ctf-player/drop-in/flag.png")
# Flatten any alpha transparency onto white, convert to 8-bit grayscale, and pad quiet zone
bg = Image.new("RGBA", raw_img.size, (255, 255, 255, 255))
bg.paste(raw_img.convert("RGBA"), mask=raw_img.convert("RGBA").split()[3])
gray = ImageOps.expand(bg.convert("L"), border=32, fill=255)

results = decode(gray) or decode(ImageOps.invert(gray))
if not results:
    raise SystemExit("[-] No QR symbol detected after quiet-zone padding and inversion")

for symbol in results:
    payload = symbol.data.decode("utf-8", errors="replace")
    print(f"[{symbol.type}] polygon={len(symbol.polygon)}pts -> {payload}")
```

Running `decode_qr.py` prints `[QRCODE] polygon=4pts -> picoCTF{p33k_@_b00_d4f92a1e}`. If `libzbar0` isn't available on a host where `opencv-python` is already installed, `cv2.QRCodeDetector().detectAndDecode(img)` gives you a pure OpenCV fallback without extra OS packages. One subtle safety detail when triaging unknown QR payloads in a terminal: always inspect raw bytes safely (or escape control characters like `\x1b`) instead of blindly printing untrusted decoded strings to your TTY, since crafted barcodes can embed ANSI terminal escape sequences.

---

## Quishing Defense & SOC Triage Workflow

In enterprise incident response, attackers increasingly rely on **Quishing (QR phishing)**—embedding QR codes inside HTML emails, SVG blocks, or PDF attachments so text-based Secure Email Gateways (SEGs) find zero suspicious strings in the message body. Scanning a work email's QR code with a personal phone also pushes the victim outside corporate endpoint protection and proxy logging, often straight into an **OAuth device-code phishing** or adversary-in-the-middle (AitM) login prompt.

A practical defensive workflow mirrors the exact steps we used above:
1. **Gateway extraction & hunting:** Flag emails that contain a single embedded PNG/JPEG/PDF with minimal body text, rasterize suspicious attachments inside an isolated worker, and run `zbarimg --raw -q` to extract embedded URLs for domain-age and reputation checks.
2. **Safe analyst triage:** Never point a mobile device at an unverified QR code. Decode to raw bytes offline, defang the scheme (`hxxps://`), and inspect punycode domains, URL shorteners, or open-redirect query parameters before detonating in a sandbox.
3. **Authentication hardening:** Enforce phishing-resistant MFA (FIDO2/WebAuthn passkeys bound to the relying-party origin) and restrict unmanaged mobile OAuth device-code flows so a scanned link cannot silently mint corporate tokens.

Thanks for reading! — **Otsumachi!!** 💙☄️✨

![Suisei Wave](/assets/wah.gif)
