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

Opening an evidence image in a desktop viewer only shows you what the renderer pulls out of the pixel stream (`IDAT` in PNG, DCT scan data in JPEG). Everything else—EXIF IFD tags, XMP XML blocks, compressed text chunks, inverted barcode modules, and bytes stitched onto the end of the file—stays invisible until you inspect the container directly. **picoCTF 2024 — QR Codes, ZBar & Image Metadata Forensics** sits right at that intersection, making it a great excuse to assemble a fast, deterministic image triage pipeline.

![Suisei Intro](/assets/images/aboutme/suisei.gif)

---

## Inside a Raster Container: Pixels, Metadata, and Overlays

Image formats are structured containers, not flat bitmaps. When you triage an unfamiliar PNG or JPEG from an incident queue or CTF prompt, data can live in three independent planes:

- **Pixel & Alpha Channels:** Visible QR codes, Data Matrix symbols, or low-contrast strings tucked into an unused alpha plane or a single RGB bit-plane.
- **Ancillary Chunks & Metadata IFDs:** EXIF tags (`ImageDescription`, `UserComment`, `XPComment`), Adobe XMP XML packets, and PNG `tEXt` / `zTXt` / `iTXt` chunks that decoders skip during rendering.
- **Post-EOF Overlay Bytes:** Arbitrary data—plain text, `ZIP` archives, or polyglot scripts—appended immediately after a PNG `IEND` chunk or a JPEG `FF D9` End-of-Image marker.

```text
PNG Byte Stream Layout
┌──────────────────┬────────────┬──────────────────┬────────────┬──────────────┬─────────────────┐
│ 89 50 4E 47 ...  │ IHDR (13B) │ tEXt / zTXt      │ IDAT * N   │ IEND (0B)    │ Appended Bytes  │
│ Magic Signature  │ Dimensions │ Metadata Chunks  │ Zlib Pixels│ + 4B CRC32   │ (Ignored by UI) │
└──────────────────┴────────────┴──────────────────┴────────────┴──────────────┴─────────────────┘
```

Because image editors often re-encode or strip chunks on save, always copy the raw artifact and record its SHA-256 digest before touching anything.

---

## Deterministic CLI Triage in Five Commands

Before reaching for GUI steganalysis tools, a short shell pass exposes magic-byte mismatches, hidden EXIF/XMP fields, malformed PNG chunks, and standard barcodes:

```bash
# 1. Work strictly on a copied artifact with verified hashes
cp evidence.png work_evidence.png
sha256sum evidence.png work_evidence.png

# 2. Check true magic bytes and dump all duplicate/unknown metadata tags
file work_evidence.png
exiftool -a -u -g1 work_evidence.png

# 3. Validate PNG chunk framing, CRCs, and trailing post-IEND data
pngcheck -v work_evidence.png

# 4. Run direct barcode/QR extraction
zbarimg --quiet --raw work_evidence.png
```

Watch the `exiftool` flags closely: `-a` keeps duplicate tags instead of hiding repeated entries, `-u` prints unknown/custom tag IDs, and `-g1` groups output by metadata family (`EXIF`, `PNG`, `XMP`) so you know which parser produced each line. Meanwhile, `pngcheck -v` reveals structural anomalies at a glance:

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

Every PNG chunk consists of `4-byte length + 4-byte type + payload + 4-byte CRC32`, totaling `12 + length` bytes. So `IEND` at `0x04735` with `length 0` ends at `0x04735 + 12 = 0x04741`. You can slice out those 256 trailing bytes cleanly without running blind `strings` noise:

```bash
dd if=work_evidence.png bs=1 skip=$((0x04741)) status=none | xxd | head -n 16
```

---

## Why ZBar Misses Valid QR Codes (and How to Fix It)

Even when a QR code sits in plain sight, `zbarimg` frequently returns empty output due to four strict assumptions in QR decoding (ISO/IEC 18004):

1. **Inverted polarity:** Light modules on a dark background fail standard dark-on-light finder-pattern scanning.
2. **Missing quiet zone:** QR scanners expect at least a 4-module white border around all four sides; cropping tight to the finder squares breaks module alignment.
3. **Sub-pixel blur:** Tiny 1px-per-module PNGs or screenshots resized with bilinear/bicubic filtering blur black/white transitions, corrupting timing patterns and Reed-Solomon error correction.
4. **Transparent alpha channels:** Flattening an RGBA QR code onto a default black buffer hides dark modules completely.

Normalizing those four variables in Python with `Pillow` and `pyzbar` resolves almost every stubborn QR image deterministically:

```python
from PIL import Image, ImageOps
from pyzbar.pyzbar import decode

def robust_qr_decode(image_path: str) -> list[str]:
    img = Image.open(image_path)

    # Composite transparent PNGs onto solid white before grayscale conversion
    if img.mode in ("RGBA", "LA") or ("transparency" in img.info):
        base = Image.new("RGBA", img.size, (255, 255, 255, 255))
        img = Image.alpha_composite(base, img.convert("RGBA")).convert("L")
    else:
        img = img.convert("L")

    # Add a 20px white quiet zone and upscale crisply using NEAREST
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

If a QR image is rotated by an odd angle or warped by perspective, `pyzbar` may still struggle; in that case, `cv2.QRCodeDetector().detectAndDecode()` handles perspective rectification across tilted finder patterns.

---

## Programmatic PNG Chunk & CRC Verification

When `pngcheck` flags custom text chunks or trailing overlays, walking the PNG chunk stream in Python lets you verify every chunk's CRC32 and decompress `zTXt` payloads cleanly:

```python
import struct
import zlib

PNG_SIG = b"\x89PNG\r\n\x1a\n"

def inspect_png_chunks(path: str) -> None:
    with open(path, "rb") as f:
        data = f.read()
    assert data.startswith(PNG_SIG), "Not a valid PNG signature"

    pos = len(PNG_SIG)
    while pos + 12 <= len(data):
        length, chunk_type = struct.unpack(">I4s", data[pos : pos + 8])
        payload = data[pos + 8 : pos + 8 + length]
        expected_crc = struct.unpack(">I", data[pos + 8 + length : pos + 12 + length])[0]
        actual_crc = zlib.crc32(chunk_type + payload) & 0xFFFFFFFF
        pos += 12 + length

        if expected_crc != actual_crc:
            print(f"[WARN] CRC mismatch in {chunk_type!r}: got {actual_crc:#x}, expected {expected_crc:#x}")

        if chunk_type == b"tEXt":
            print(f"[tEXt] {payload.decode('latin-1', errors='replace')}")
        elif chunk_type == b"zTXt":
            key, rest = payload.split(b"\x00", 1)
            text = zlib.decompress(rest[1:]).decode("latin-1", errors="replace")
            print(f"[zTXt] {key.decode('latin-1')}: {text}")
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

## Securing Production Image Upload Pipelines

Every container quirk used in image forensics translates directly into privacy leaks or parser bugs in production upload endpoints:

- **Sanitize and re-encode on ingest:** Users regularly upload photos containing GPS coordinates, camera serial numbers, and author strings in EXIF/XMP blocks. Decoding and re-encoding uploads through `libvips` or `Pillow` (without forwarding `exif` or `pnginfo`) strips ancillary chunks and drops post-EOF polyglot overlays automatically.
- **Cap pixel dimensions against decompression bombs:** A crafted 50 KB PNG claiming `65535 x 65535` pixels in `IHDR` expands to gigabytes of uncompressed zeroes in worker RAM. Enforce `Image.MAX_IMAGE_PIXELS` strictly before calling `Image.open()`.
- **Isolate media origins:** Validate magic bytes rather than filenames, serve user-supplied media from a separate cookie-less domain, and send `X-Content-Type-Options: nosniff` alongside `Content-Security-Policy: sandbox` so polyglot payloads cannot execute scripts in a browser.

---

## Thanks for reading!

Keep your hashes verified and your pixels clean — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)
