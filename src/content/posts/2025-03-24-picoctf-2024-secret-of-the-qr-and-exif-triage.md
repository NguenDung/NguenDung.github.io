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
readingTime: 6
---

Double-clicking an evidence image in a desktop viewer only surfaces what the renderer decompresses out of the pixel stream (`IDAT` zlib chunks in PNG or DCT scan coefficients in JPEG). Everything outside that pixel path—EXIF IFD directories, Adobe XMP packets, ancillary PNG text chunks, inverted barcode modules, and raw bytes stitched past `IEND`—goes completely unseen unless you parse the container structure directly. **picoCTF 2024 — QR Codes, ZBar & Image Metadata Forensics** sits right at that boundary, making it a practical anchor for building a fast, repeatable image-triage workflow.

![Suisei Intro](/assets/images/aboutme/suisei.gif)

---

## Three Planes Inside a Raster Image Container

Image formats are chunked or tagged binary containers, never simple grids of RGB values. When you inspect an unfamiliar PNG or JPEG during an investigation, hidden or overlooked artifacts usually fall into one of three planes:

- **Pixel & Alpha Buffers:** Visible QR codes, Data Matrix barcodes, or low-contrast overlays stashed inside an unused alpha channel or individual RGB bit-planes. Because PNG `IHDR` supports grayscale (`0`), RGB (`2`), palette (`3`), and RGBA (`6`) color types across 1- to 16-bit depths, a single least-significant bit or alpha mask can hold crisp binary artwork invisible in light or dark preview panes.
- **Metadata IFDs & Ancillary Chunks:** EXIF tags (`ImageDescription`, `UserComment`, `XPComment`), XMP XML packets, and PNG `tEXt`, `zTXt`, or `iTXt` chunks skipped entirely by image viewers. Note that JPEG stores EXIF/XMP inside `APP1` (`FF E1`) markers ahead of the compressed scan data, and Microsoft-authored `XPComment` tags store UTF-16LE strings that plain `strings` misses unless given `-e l`.
- **Post-EOF Overlays:** Arbitrary payloads—text notes, concatenated `ZIP` archives, or polyglot files—appended after a PNG `IEND` terminator or a JPEG `FF D9` End-of-Image marker.

```text
PNG Byte Stream Layout
┌──────────────────┬────────────┬──────────────────┬────────────┬──────────────┬─────────────────┐
│ 89 50 4E 47 ...  │ IHDR (13B) │ tEXt / zTXt      │ IDAT * N   │ IEND (0B)    │ Appended Bytes  │
│ Magic Signature  │ Dimensions │ Metadata Chunks  │ Zlib Pixels│ + 4B CRC32   │ (Ignored by UI) │
└──────────────────┴────────────┴──────────────────┴────────────┴──────────────┴─────────────────┘
```

Because image viewers and editors frequently re-encode pixels or drop unknown chunks on save, always duplicate the evidence file and record its SHA-256 digest before touching anything.

---

## Five-Command CLI Sweep (`exiftool`, `pngcheck`, `zbarimg`)

Before opening heavy GUI tools, five deterministic CLI commands verify magic bytes, dump every metadata tag, check chunk CRC framing, and extract standard barcodes:

```bash
# 1. Work on a verified copy so the original evidence stays untouched
cp evidence.png work_evidence.png
sha256sum evidence.png work_evidence.png

# 2. Verify magic bytes and dump all duplicate/unknown metadata tags
file work_evidence.png
exiftool -a -u -g1 work_evidence.png

# 3. Audit PNG chunk framing, CRC32 checksums, and trailing post-IEND data
pngcheck -v work_evidence.png

# 4. Run direct QR / barcode decoding
zbarimg --quiet --raw work_evidence.png
```

Three `exiftool` flags make a huge difference here: `-a` keeps duplicate tags instead of silently hiding repeated fields, `-u` outputs unknown custom tag IDs, and `-g1` groups lines by parser family (`EXIF`, `PNG`, `XMP`). Meanwhile, `pngcheck -v` exposes structural tampering immediately:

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

Every PNG chunk uses `4-byte big-endian length + 4-byte ASCII type + payload + 4-byte CRC32` (`12 + length` bytes total). When `IEND` starts at `0x04735` with `length 0`, the PNG stream ends at `0x04735 + 12 = 0x04741`. You can carve those exact 256 trailing bytes cleanly without wading through `strings` noise, or check whether they contain a concatenated ZIP (`PK\x03\x04`) since `unzip` reads central directories backward from EOF while PNG decoders stop at `IEND`:

```bash
dd if=work_evidence.png bs=1 skip=$((0x04741)) status=none | xxd | head -n 16
```

---

## Why ISO/IEC 18004 Rejects Otherwise Readable QR Codes

Even when a QR code looks sharp to the human eye, `zbarimg` often prints nothing at all when an image breaks one of four ISO/IEC 18004 assumptions:

1. **Inverted contrast:** Light modules on a dark background fail standard dark-on-light finder-pattern detection (`1:1:3:1:1` black/white ratio across the three corner squares).
2. **Missing quiet zone:** The spec requires at least a 4-module white border around all four edges; screenshots cropped flush against the finder squares break grid synchronization.
3. **Resampling blur:** Tiny 1px-per-module QR PNGs stretched with bilinear or bicubic filtering smear module edges, corrupting timing patterns and exhausting Reed-Solomon error correction (`L/M/Q/H`).
4. **Transparent alpha channels:** Flattening an RGBA QR code onto an uninitialized black canvas turns dark modules invisible.

Normalizing those four conditions in Python with `Pillow` and `pyzbar` recovers stubborn QR symbols reliably:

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

If a photographed QR code sits at an oblique angle or suffers from perspective warp, `pyzbar` can still miss the alignment grid; `cv2.QRCodeDetector().detectAndDecode()` handles perspective rectification across tilted finder squares. Also remember that Reed-Solomon error correction (`L` 7%, `M` 15%, `Q` 25%, `H` 30%) only absorbs discrete module damage—when sub-pixel resampling blurs every module boundary across a row or column, crisp `NEAREST` upscaling plus hard thresholding (`img.point(lambda p: 255 if p > 128 else 0)`) cleans the timing pattern far more reliably than rotating blindly.

---

## Chunk Framing, CRC32 Checks & `zTXt` Extraction

When `pngcheck` flags custom text chunks, CRC mismatches, or trailing data, walking the PNG chunk chain in Python lets you verify every CRC32 (`chunk_type + payload`) and decompress `zTXt` zlib payloads cleanly—note that `iTXt` chunks can also store UTF-8 text either uncompressed or zlib-compressed depending on the compression flag byte:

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

## Hardening Upload & Media-Processing Pipelines

Every container detail exploited in image forensics maps straight onto privacy leaks or parser vulnerabilities in production web services:

- **Re-encode uploads on ingest:** User photos regularly carry GPS coordinates, device serial numbers, and software strings inside EXIF/XMP blocks. Decoding and re-encoding uploads via `libvips` or `Pillow` (without forwarding `exif` or `pnginfo`) strips ancillary chunks and drops post-`IEND` polyglot bytes automatically.
- **Cap pixel dimensions against decompression bombs:** A tiny 50 KB PNG claiming `65535 x 65535` pixels in `IHDR` inflates into gigabytes of uncompressed zeroes in worker RAM; enforce `Image.MAX_IMAGE_PIXELS` and file-size limits before decoding.
- **Isolate user media origins:** Validate magic bytes rather than filenames, serve uploaded media from a separate cookie-less origin, and set `X-Content-Type-Options: nosniff` alongside `Content-Security-Policy: sandbox` so polyglot attachments cannot execute script in browsers.

---

Keep your hashes verified and your pixels clean — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)
