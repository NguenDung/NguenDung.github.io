---
title: "picoCTF 2021 — Matryoshka Doll"
description: "File carving walkthrough for picoCTF 2021 Matryoshka Doll: recursively unpacking nested ZIP archives hidden inside PNG images using binwalk."
pubDate: "2026-03-23"
slug: "picoctf-2021-matryoshka-doll"
category: "Forensics"
series: "picoctf"
seriesOrder: 14
difficulty: "Beginner"
tags: ["picoctf", "forensics", "polyglot", "bash-cli"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 6
---

Two different file parsers can read the exact same sequence of bytes and reach completely valid—yet totally contradictory—conclusions about what the file is. Image decoders scan forward from byte `0` and stop the instant they hit an end-of-stream marker; archive utilities scan backward from `EOF` to locate their directory footer and ignore whatever sits ahead of it. **picoCTF 2021 — Matryoshka Doll** exploits that exact parser asymmetry four layers deep.

![Suisei](/assets/images/picoctf/suisei-2.gif)

---

## When Two File Formats Share One Byte Stream

The challenge provides a single file named `dolls.jpg` alongside a hint referencing Russian nesting dolls. Opening `dolls.jpg` in an image viewer renders an ordinary picture of a wooden doll with zero visual distortion—no corrupted bottom rows, no error popups. That tells us immediately that any hidden data lives outside the decoded pixel buffer.

Never trust a filename extension during triage. Starting with `file` (which inspects leading magic bytes via `libmagic`) and `binwalk` (which scans the entire byte stream for known format signatures) exposes two surprises right away:

```bash
$ file dolls.jpg
dolls.jpg: PNG image data, 594 x 1104, 8-bit/color RGBA, non-interlaced

$ binwalk dolls.jpg
DECIMAL       HEXADECIMAL     DESCRIPTION
--------------------------------------------------------------------------------
0             0x0             PNG image, 594 x 1104, 8-bit/color RGBA, non-interlaced
41            0x29            Zlib compressed data, best compression
272458        0x4284A         TIFF image data, big-endian, offset of first image directory: 8
272606        0x428DE         Zip archive data, at least v2.0 to extract, compressed size: 378946, uncompressed size: 383938, name: base_images/2_c.jpg
651700        0x9F1B4         End of Zip archive, footer length: 22
```

First, `dolls.jpg` is not a JPEG (`FF D8 FF`) at all—it starts with the 8-byte PNG signature (`89 50 4E 47 0D 0A 1A 0A`). Second, at offset `0x428DE` (decimal `272606`), an entire ZIP archive containing `base_images/2_c.jpg` is concatenated onto the tail of the PNG. Notice the `TIFF image data` signature at `0x4284A` as well: PNG's `eXIf` chunk wraps a raw TIFF/EXIF header beginning with `MM\x00\x2A` (big-endian TIFF magic), so `binwalk` flags it as embedded metadata rather than a separate hidden file. Distinguishing benign metadata chunks from appended container signatures saves you from chasing false leads during triage.

---

## Offset Anatomy: Forward Chunk Parsing vs. Backward EOCD

To see why concatenating a ZIP after a PNG creates a valid polyglot rather than a broken file, look at how both containers are laid out sequentially:

```text
Offset 0x00000                                   Offset 0x428D2      0x428DE             0x9F1CA
+--------------+------+--------+------+---------+-------------------+-------------------+-------+
| PNG Magic    | IHDR | IDAT.. | EXIF | IEND    | ZIP Local Header  | Deflate Payload   | EOCD  |
| 89 50 4E 47  |      | (zlib) | TIFF | + CRC32 | 50 4B 03 04       | base_images/2_c.. | 50 4B |
+--------------+------+--------+------+---------+-------------------+-------------------+-------+
|--------------- libpng reads forward --------->| (stops at IEND)
                                                 |<--------- unzip scans backward from EOF -----|
```

Every PNG chunk uses the layout `[4-byte length][4-byte type][payload][4-byte CRC32]`. The PNG specification encodes chunk semantics in the ASCII case bits of the 4-byte chunk name: uppercase first letters (`IHDR`, `IDAT`, `IEND`) mark *critical* chunks required for decoding, whereas lowercase first letters (`eXIf`, `tEXt`) mark *ancillary* chunks a viewer can safely ignore. A compliant parser like `libpng` walks chunks from offset `0x00`, validates each CRC32, and halts the moment it processes the zero-length `IEND` chunk (`49 45 4E 44 AE 42 60 82`). Whatever bytes follow `IEND` are never touched.

ZIP tools take the opposite path. Because the ZIP format supports self-extracting SFX stubs prepended before the archive, `unzip` and `7z` seek to the end of the file, search backward for the End of Central Directory (EOCD) signature `50 4B 05 06`, and parse the Central Directory relative to that footer. Confirming the exact boundary at `0x428d0` with `xxd` shows `IEND`'s fixed CRC32 (`AE 42 60 82`) sitting directly adjacent to the ZIP local file header (`50 4B 03 04`):

```bash
$ xxd -s 0x428d0 -l 32 dolls.jpg
000428d0: 0000 0000 4945 4e44 ae42 6082 504b 0304  ....IEND.B`.PK..
000428e0: 1400 0000 0800 ...                       .......
```

---

## Peeling the Layers: Manual Carving vs. Recursive Extraction

### 1. Manual Carving with `dd` and `unzip`

Running `unzip dolls.jpg` directly often works, though `unzip` warns about extra prepended bytes (`warning: 272606 extra bytes at beginning or within zipfile`) because the Central Directory records offsets relative to byte `0` of the standalone ZIP unless corrected with `zip -A`. Stricter parsers—such as custom validation scripts or streaming unzip utilities—can reject unadjusted offsets, so carving from byte `272606` with `dd` and running `unzip -t layer1.zip` to verify CRC32 checksums produces a clean archive before peeling each nested layer:

```bash
$ dd if=dolls.jpg of=layer1.zip bs=1 skip=272606 status=none
$ unzip -q layer1.zip -d layer1

$ unzip -q layer1/base_images/2_c.jpg -d layer2
$ unzip -q layer2/base_images/3_c.jpg -d layer3
$ unzip -q layer3/base_images/4_c.jpg -d layer4

$ ls -la layer4/
flag.txt
$ cat layer4/flag.txt
picoCTF{...}
```

### 2. Recursive Extraction with `binwalk -eM`

When a sample nests dozens of layers instead of four, passing `-e` (extract) and `-M` (matryoshka recursion) tells `binwalk` to re-scan every extracted output automatically:

```bash
$ binwalk -eM dolls.jpg
$ find _dolls.jpg.extracted -name "flag.txt" -exec cat {} +
picoCTF{...}
```

Watch out for two operational quirks when relying on `binwalk -eM`. First, `binwalk` extracts raw `zlib` streams (`0x29 Zlib compressed data`) alongside containers, generating noisy decompressed blobs unless filtered or pruned. Second, running automated recursive extraction against untrusted uploads without depth and size limits exposes your host to symlink traversal or `42.zip`-style decompression bombs. Before extracting anything, a five-line Python check can inspect the exact `IEND` boundary and verify whether trailing overlay bytes exist:

```python
with open("dolls.jpg", "rb") as f:
    data = f.read()

iend = data.find(b"IEND")
trailer_offset = iend + 8  # 4-byte chunk type ("IEND") + 4-byte CRC32
print(f"PNG ends at {trailer_offset:#x}, trailing bytes={len(data) - trailer_offset}")
print(f"Trailing magic={data[trailer_offset:trailer_offset+4]!r}")
```

---

## Defending Upload Pipelines Against Appended Polyglots

Threat actors use the exact same `PNG + ZIP/HTML/JS` concatenation technique to smuggle payloads past upload gateways that only check file extensions, HTTP `Content-Type`, or leading `libmagic` signatures.

- **Re-encode untrusted images (CDR):** Never serve raw user-uploaded images directly from static buckets. Decode uploads into a raw pixel buffer using `libvips` or `Pillow` and re-encode a clean PNG/JPEG—this strips every byte past `IEND` or JPEG's `EOI` (`FF D9`) along with risky EXIF/XMP chunks.
- **Detect trailing overlays in scanners:** Flag any PNG where `file_size > iend_offset + 8`. A compact `yara` rule catches ZIP payloads appended directly after `IEND`:

```yara
rule PNG_Appended_Zip_Polyglot {
    condition:
        uint32be(0) == 0x89504E47 and
        for any i in (0..filesize - 12): (
            uint32be(i) == 0x49454E44 and
            uint32be(i + 4) == 0xAE426082 and
            uint32be(i + 8) == 0x504B0304
        )
}
```

- **Sandbox recursive unpackers:** Enforce strict caps on recursion depth, extracted entry count, and total uncompressed bytes whenever scanning nested containers. A tiny nested archive can expand into gigabytes via overlapping DEFLATE streams, exhausting disk or memory unless the extractor tracks cumulative decompressed output and rejects symlinks escaping the extraction root.

---

## Thanks for reading!

Until next time — keep checking past `IEND` and stay curious — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/krypton/sui.gif)
