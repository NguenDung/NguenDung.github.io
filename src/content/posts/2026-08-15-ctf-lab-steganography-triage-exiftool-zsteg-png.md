---
title: "CTF Field Lab — Image & Audio Stego Triage: exiftool, pngcheck & Spectrograms"
description: "Structured checklist for PNG, JPEG, WAV, and PDF forensic triage — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-08-20"
slug: "ctf-lab-steganography-triage-exiftool-zsteg-png"
category: "Forensics"
series: "ctf-labs"
seriesOrder: 15
difficulty: "Beginner"
tags: ["ctf-labs", "forensics", "steganography", "polyglot"]
officialUrl: "https://ctftime.org/"
featured: false
comments: true
readingTime: 5
---

Brute-forcing `steghide` with `rockyou.txt` against a `.png` file is a rite of passage—mostly because `steghide` doesn't even support PNG, and half the time the file named `cover.jpg` actually starts with `89 50 4E 47`. Media forensics becomes fast and predictable the moment you stop guessing tools and inspect containers from the outer bytes inward: signature, chunk structure, spatial bit planes, and finally frequency transforms.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## Container Structure Dictates Where Data Can Survive

Every image or audio format enforces strict rules about what a parser reads and what it silently ignores:

```text
  PNG Binary Layout:
  ┌──────────────┬───────────────┬────────────┬───────────────┬──────────┬─────────────────┐
  │ 8B Magic     │ IHDR (13B)    │ tEXt/zTXt  │ IDAT (zlib)   │ IEND     │ Trailing Bytes  │
  │ 89 50 4E 47  │ W, H, CRC32   │ Comments   │ Pixels (DEFL) │ AE 42 .. │ (ZIP/PDF/Blob)  │
  └──────────────┴───────────────┴────────────┴───────────────┴──────────┴─────────────────┘
```

- **Metadata & trailing polyglots:** Parsers stop decoding PNGs at `IEND` (`49 45 4E 44 AE 42 60 82`) and JPEGs at `EOI` (`FF D9`), whereas `unzip` reads the End of Central Directory from the **end** of a file. Appending a ZIP archive after `IEND` produces a valid polyglot that opens cleanly in both an image viewer and `unzip`.
- **Lossless LSB vs. Lossy JPEG DCT:** Flipping the Least Significant Bit (bit 0) of RGB channels or 16-bit PCM audio samples survives lossless compression (`PNG`, `BMP`, `WAV`, `FLAC`). JPEG, by contrast, converts RGB to YCbCr, runs 8x8 Discrete Cosine Transforms, quantizes coefficients, and Huffman-encodes them—wiping out spatial pixel LSBs. JPEG stego tools (`steghide`, `outguess`) modify the quantized DCT coefficients instead.

---

## Step 1: Signatures, Extended Metadata & Surgical Carving

Verify true magic bytes with `file` and `xxd` before trusting any filename extension. Then dump every metadata group (`-a` duplicates, `-u` unknown tags, `-g1` group names) with `exiftool`, and run a read-only `binwalk` scan to map embedded offsets before extracting anything:

```bash
file mystery.bin
xxd -l 16 mystery.bin
exiftool -a -u -g1 mystery.bin | grep -iE 'comment|author|software|warning|description|xp'
binwalk mystery.bin
```

Avoid running `binwalk -e` blindly on untrusted challenge files—automated extraction scripts can hit path-traversal or symlink edge cases on crafted archives. Instead, read the decimal offset reported by `binwalk` (say `412890`) and carve the trailing payload cleanly with `dd`:

```bash
dd if=mystery.bin of=carved_tail.zip bs=1 skip=412890 status=none
unzip -l carved_tail.zip
```

---

## Step 2: PNG Chunk Validation, Cropped `IHDR` & `zsteg`

`pngcheck -vtp7` walks every PNG chunk, prints `tEXt`/`zTXt`/`iTXt` contents, flags trailing bytes after `IEND`, and verifies each chunk's CRC32 checksum:

```bash
pngcheck -vtp7 mystery.png | head -n 25
zsteg -a mystery.png | head -n 20
```

Watch out for two classic PNG tricks when reading `pngcheck` output:
1. **CRC mismatch on `IHDR`:** Image height lives in bytes 20–23 (`>I` big-endian) of the `IHDR` chunk. If an author shrinks the height to hide the bottom third of an image without updating `IHDR`'s 4-byte CRC32, strict parsers (`pngcheck`, Chrome) reject the file while lenient viewers still render the cropped top. Conversely, if the author updated the `IHDR` CRC after shrinking height, `pngcheck` reports `OK` while `IDAT` still decompresses extra scanlines that viewers discard! Note that every decompressed PNG scanline starts with a 1-byte filter type (`0..4` for None, Sub, Up, Average, Paeth), so computing the expected raw scanline width (`1 + width * channels * bit_depth / 8`) lets you deduce the true height from `len(zlib.decompress(idat))` and fix `IHDR` (`struct.pack(">I", new_height)` + `zlib.crc32(...)`).
2. **Bit-plane interleaving:** `zsteg -a` sweeps single and multi-bit LSB combinations (`b1,rgb,lsb,xy`, `b2,bgr`, etc.) across PNGs and BMPs automatically, but ignore noisy random-looking hits unless printable text or recognizable magic headers (`PK`, `%PDF`, `89 50 4E 47`) appear. Remember that `zsteg` will not inspect JPEGs—for `.jpg` files, inspect `FF D9` trailing bytes with `binwalk`/`xxd` and check transform-domain embeds with `steghide info`.

---

## Step 3: Audio Spectrograms & Little-Endian PCM Bits

For `.wav` or `.flac` files with unnatural metallic chirps or high-frequency hiss, generate a Short-Time Fourier Transform (STFT) spectrogram first using `sox` or `ffmpeg`:

```bash
sox signal.wav -n spectrogram -x 1600 -y 600 -o spectrogram.png
# Or with ffmpeg:
ffmpeg -v error -i signal.wav -lavfi showspectrumpic=s=1600x600:legend=1 ffmpeg_spec.png
```

When a spectrogram looks clean, check raw PCM sample LSBs via Python's built-in `wave` module. Remember an essential audio detail: standard 16-bit PCM `.wav` frames are **signed little-endian** (`int16`), meaning the **even byte** (`raw[0]`, `raw[2]`, ...) holds the least-significant byte of each sample, while `raw[1]` holds the MSB:

```python
import wave

with wave.open("signal.wav", "rb") as w:
    sampwidth = w.getsampwidth()
    raw = w.readframes(w.getnframes())

# Step by sampwidth (e.g., 2 bytes for 16-bit PCM) so we read each sample's true LSB byte
sample_lsb_bytes = raw[0::sampwidth]
bits = "".join(str(b & 1) for b in sample_lsb_bytes[:4096])
decoded = bytes(int(bits[i:i + 8], 2) for i in range(0, len(bits) - 7, 8))
print(decoded[:64])
```

Sampling every byte blindly (`raw[:4096]`) instead of stepping by `sampwidth` corrupts the bit stream on 16-bit or 24-bit audio because half the bits come from upper sample bytes.

---

## Step 4: Hardening Media Upload Pipelines Against Polyglots

Outside CTFs, attackers abuse image containers to smuggle HTML/JS XSS payloads inside `tEXt`/EXIF fields, append ZIP archives past `IEND`, or upload oversized `IHDR` dimensions (decompression bombs) that exhaust server RAM during thumbnailing.

- **Re-encode every untrusted upload:** Never serve raw user-uploaded bytes directly. Decode pixels inside an isolated worker (`libvips` or `Pillow`) with strict dimension limits (`Image.MAX_IMAGE_PIXELS`) and re-encode to a fresh file—automatically stripping EXIF, ancillary chunks, LSB stego, and post-EOF trailing payloads.
- **Isolate serving origin & headers:** Serve user media from a separate sandboxed domain with `X-Content-Type-Options: nosniff` and `Content-Disposition: attachment` for non-inline assets so browsers never MIME-sniff polyglot content as HTML or JavaScript.
- **Detect anomalous tails at ingestion:** Flag uploads whose byte size exceeds EOF (`IEND` / `FF D9`) by more than a few padding bytes or whose magic header disagrees with the HTTP `Content-Type`.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/utumno/sui.gif)
