---
title: "picoCTF 2024 — QR Codes, ZBar & Image Metadata Forensics"
description: "Automating QR code decoding, EXIF comment extraction, and trailing byte checks across image evidence sets."
pubDate: "2025-05-06"
slug: "picoctf-2024-secret-of-the-qr-and-exif-triage"
category: "Forensics"
series: "picoctf"
seriesOrder: 42
difficulty: "Beginner"
tags: ["picoctf","forensics","steganography","bash-cli","encoding"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 5
---

Yahallo, investigators! **SuiiKawaii** here! ✨ Visual pixels rarely tell the whole story when you open an image in a forensic triage queue. Between embedded barcodes, EXIF comment tags, PNG text chunks, and trailing payloads appended past end-of-file markers, **picoCTF 2024 — QR Codes, ZBar & Image Metadata Forensics** is a great excuse to build a fast, repeatable CLI + Python triage workflow.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## Why Images Hide More Than Pixels

When an image arrives from an incident response capture or a CTF forensics prompt, treating it as "just a picture" misses three distinct storage layers inside standard raster formats:

- **Visual Layer (Stego / Barcodes):** QR codes, Data Matrix symbols, or low-contrast overlays hidden in the RGB channels or alpha plane.
- **Metadata & Ancillary Chunks:** EXIF fields (`ImageDescription`, `UserComment`, `Artist`), XMP XML blocks, and PNG `tEXt` / `zTXt` / `iTXt` chunks that image viewers ignore when rendering.
- **Appended Overlay Data:** Arbitrary files (`ZIP`, `tar`, plaintext, or polyglots) concatenated right after a PNG `IEND` chunk or a JPEG `FF D9` End-of-Image marker.

Because every parser treats these layers differently, good triage starts on a **read-only copy** with deterministic hashing so you never corrupt timestamps or bytes mid-investigation.

---

## First-Pass CLI Triage Pipeline

Before reaching for heavy GUI suites, a five-command shell pass surfaces magic-byte mismatches, metadata tags, QR payloads, and structural anomalies in under two seconds:

```bash
# 1. Preserve integrity and work on an immutable copy
cp evidence.png work_evidence.png
sha256sum evidence.png work_evidence.png

# 2. Verify true file type vs extension, then dump all metadata
file work_evidence.png
exiftool -a -u -g1 work_evidence.png

# 3. Validate PNG chunk sequence and detect trailing bytes after IEND
pngcheck -v work_evidence.png

# 4. Attempt direct barcode/QR extraction
zbarimg --quiet --raw work_evidence.png
```

Here is what an informative triage output looks like when a file hides both a custom PNG text chunk and extra trailing data past `IEND`:

```text
$ pngcheck -v work_evidence.png
File: work_evidence.png (18492 bytes)
  chunk IHDR at offset 0x0000c, length 13
    290 x 290 image, 8-bit grayscale, non-interlaced
  chunk tEXt at offset 0x00025, length 48, keyword: Comment
  chunk IDAT at offset 0x00061, length 18120
  chunk IEND at offset 0x04735, length 0
additional data after IEND chunk (256 bytes)
```

That single line—`additional data after IEND chunk`—tells you immediately that `IEND` ended at `0x4735 + 12 = 0x4741`, leaving 256 unrendered bytes waiting at the tail of the file. Running `exiftool -a -u -g1` with `-a` (duplicate tags) and `-u` (unknown tags) simultaneously guarantees hidden comments aren't silently collapsed.

---

## Handling Tricky QR Codes with Pillow & PyZBar

In real captures and CTF puzzles alike, `zbarimg` occasionally returns nothing on a valid QR code because of four common quirks:

1. **Inverted polarity:** Light modules on a dark background instead of dark-on-light.
2. **Missing quiet zone:** The QR code touches the image border with zero white margin around it.
3. **Tiny module size:** Each QR module is only `1px` wide, causing anti-aliasing failures unless upscaled with nearest-neighbor interpolation.
4. **Alpha transparency:** Transparent backgrounds render as black when flattened naively.

Instead of guessing manually in an image editor, normalize the image programmatically and test both polarities:

```python
from pathlib import Path
from PIL import Image, ImageOps
from pyzbar.pyzbar import decode

def robust_qr_decode(image_path: str) -> list[str]:
    img = Image.open(image_path)

    # Composite transparent PNGs onto a solid white background first
    if img.mode in ("RGBA", "LA") or ("transparency" in img.info):
        base = Image.new("RGBA", img.size, (255, 255, 255, 255))
        img = Image.alpha_composite(base, img.convert("RGBA")).convert("L")
    else:
        img = img.convert("L")

    # Add a 20px white quiet zone and upscale crisply with NEAREST
    padded = ImageOps.expand(img, border=20, fill=255)
    upscaled = padded.resize(
        (padded.width * 3, padded.height * 3),
        resample=Image.Resampling.NEAREST,
    )

    results = []
    for candidate in (upscaled, ImageOps.invert(upscaled)):
        for symbol in decode(candidate):
            results.append(f"[{symbol.type}] {symbol.data.decode('utf-8', errors='replace')}")
    return results

if __name__ == "__main__":
    for item in robust_qr_decode("work_evidence.png"):
        print(item)
```

Using `Image.Resampling.NEAREST` is essential here: bicubic or bilinear resizing blurs module corners and can break Reed-Solomon error correction on dense Version 10+ QR codes.

---

## Parsing PNG Chunks & Inspecting Trailing Bytes

When `pngcheck` flags custom `tEXt` / `zTXt` chunks or trailing bytes after `IEND`, inspecting the raw PNG chunk framing in Python takes twenty lines and avoids blind `strings` noise:

```python
import struct
import zlib

PNG_SIG = b"\x89PNG\r\n\x1a\n"

def inspect_png_chunks(path: str) -> None:
    data = open(path, "rb").read()
    assert data.startswith(PNG_SIG), "Not a valid PNG signature"

    pos = len(PNG_SIG)
    while pos + 8 <= len(data):
        length, chunk_type = struct.unpack(">I4s", data[pos : pos + 8])
        payload = data[pos + 8 : pos + 8 + length]
        pos += 12 + length  # 4 len + 4 type + payload + 4 CRC

        if chunk_type == b"tEXt":
            print(f"[tEXt] {payload.decode('latin-1', errors='replace')}")
        elif chunk_type == b"zTXt":
            key, rest = payload.split(b"\x00", 1)
            text = zlib.decompress(rest[1:]).decode("latin-1", errors="replace")
            print(f"[zTXt] {key.decode()}: {text}")
        elif chunk_type == b"IEND":
            trailing = data[pos:]
            print(f"[IEND] Trailing bytes: {len(trailing)}")
            if trailing:
                print(trailing[:120])
            break

if __name__ == "__main__":
    inspect_png_chunks("work_evidence.png")
```

---

## Hardening Image Upload Pipelines

Every trick that makes image forensics fun in a CTF creates privacy and security risk in production web services:

- **Strip metadata on ingest:** User-uploaded photos frequently carry GPS coordinates, device serials, and author names inside EXIF/XMP blocks. Re-encoding uploads cleanly with `Pillow` or `libvips` removes hidden chunks and trailing polyglot payloads automatically.
- **Guard against decompression bombs:** Set `Image.MAX_IMAGE_PIXELS` strictly before calling `Image.open()` so crafted `IHDR` dimensions cannot exhaust worker RAM.
- **Never trust file extensions:** Validate magic headers and decode-reencode to a safe raster format served from a separate, sandboxed media origin.

---

## Thanks for reading!

Keep your hashes verified and your pixels clean — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
