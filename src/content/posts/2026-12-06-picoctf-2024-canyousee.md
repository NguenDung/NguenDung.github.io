---
title: "picoCTF 2024 — CanYouSee"
description: "Digital forensics walkthrough for picoCTF 2024 CanYouSee: extracting hidden EXIF image metadata with exiftool and decoding the Base64 Attribution URL."
pubDate: "2025-11-16"
slug: "picoctf-2024-canyousee"
category: "Forensics"
series: "picoctf"
seriesOrder: 7
difficulty: "Beginner"
tags: ["picoctf", "forensics", "encoding", "bash-cli", "recon", "steganography"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 5
---

Opening `ukn_reality.jpg` in a standard image viewer gives you a crisp 4308×2875 photograph with zero visual distortion, color banding, or obvious artifacts. In digital forensics, that clean rendering is usually your first hint that pixel-domain steganography tools are looking in the wrong layer. **picoCTF 2024 — CanYouSee** is a sharp reminder that binary image formats carry rich structured metadata containers right alongside their pixel data.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

## Challenge Overview

The prompt offers little beyond the file itself:

> *"How about some hide and seek? Download this file and find the flag."*

Grabbing the challenge download gives you `unknown.zip`, which unpacks to a single JPEG file named `ukn_reality.jpg`. Before reaching for `steghide` or `zsteg` (and note that `zsteg` only inspects PNG and BMP bitplanes anyway), the fastest move is checking the container structure from top to bottom.

---

## Triage First: Verifying the JPEG Container

With any unfamiliar archive or media file in a forensics or incident-response queue, list the archive contents before unpacking and verify the extracted file's cryptographic hash, magic bytes, and trailing structure:

```bash
unzip -l unknown.zip
unzip -q unknown.zip
sha256sum ukn_reality.jpg
file ukn_reality.jpg
binwalk ukn_reality.jpg
```

Here, `file` identifies `ukn_reality.jpg` as standard `JPEG image data, JFIF standard 1.01`, and `binwalk` confirms there are no concatenated ZIP archives, ELF binaries, or trailing polyglot payloads appended after the JPEG End-of-Image (`FF D9`) marker. If you ever want to double-check a file without `binwalk`, walking the raw marker chain with a short Python script or `xxd` verifies every segment offset directly—keeping in mind that `0xFF 0x00` byte-stuffing only appears inside the entropy-coded `SOS` image scan, never in header metadata segments. With appended files ruled out, the next place structured text hides inside a JPEG is its application marker segments (`APP0`–`APP15`) and comment blocks (`COM`).

---

## Anatomy of a JPEG File & XMP Segments

A JPEG bitstream is not a flat header followed by pixels—it is a linked chain of marker-length-payload segments before the entropy-coded image scan begins:

```text
+--------+--------------------+----------------------------+------------------+--------+
| FF D8  | FF E0 [len] JFIF   | FF E1 [len] EXIF / XMP     | DQT / SOF0 / SOS | FF D9  |
|  SOI   | (resolution, DPI)  | (XML RDF & camera tags)    | (compressed MCU) |  EOI   |
+--------+--------------------+----------------------------+------------------+--------+
                                      │
                                      └─► http://ns.adobe.com/xap/1.0/\0
                                          <x:xmpmeta> ... cc:attributionURL="..."
```

Every segment starts with a two-byte marker (`0xFF` plus a type byte) and a **16-bit big-endian length field** (which caps a single standard `APP1` segment at `65,535` bytes unless split via `ExtendedXMP`). Inside `FF E1` (`APP1`), cameras and editors write two distinct formats:

1. **EXIF (`Exif\0\0`):** Binary TIFF-style IFD tag tables storing shutter speed, camera model, timestamps, and GPS coordinates.
2. **XMP (`http://ns.adobe.com/xap/1.0/\0`):** A UTF-8 RDF/XML packet holding extensible namespaces such as Dublin Core (`dc:`), Photoshop (`photoshop:`), and Creative Commons (`cc:attributionURL`).

Because image viewers ignore unrecognized or non-rendering XML attributes inside XMP, authors—and threat actors staging encoded configuration drops—can store Base64 payloads inside standard attribution fields without altering a single decoded pixel.

---

## Extracting & Decoding the `AttributionURL` Tag

Dump all metadata grouped by namespace with `exiftool`, enabling `-G1` (group names), `-a` (keep duplicate tags across segments), and `-s` (exact tag names):

```bash
exiftool -G1 -a -s ukn_reality.jpg
```

Near the `[JFIF]` and `[Composite]` entries, the `[XMP-cc]` block stands out immediately:

```text
[File]          FileType                        : JPEG
[File]          MIMEType                        : image/jpeg
[JFIF]          JFIFVersion                     : 1.01
[JFIF]          ResolutionUnit                  : inches
[XMP-cc]        AttributionURL                  : cGljb0NURntNRTc0RDQ3QV9ISUREM05f...==
[Composite]     ImageSize                       : 4308x2875
```

Notice the `cGljb0NURnt` prefix and `==` padding. Because Base64 packs three 8-bit ASCII bytes into four 6-bit characters:
- `pic` (`0x70 0x69 0x63`) encodes to `cGlj`
- `oCT` (`0x6f 0x43 0x54`) encodes to `b0NU`
- `F{...` (`0x46 0x7b ...`) starts with `Rnt`

Spotting `cGljb0NURnt` on sight as `picoCTF{` saves seconds on almost every Forensics board. Use `exiftool -s3` to print only the raw tag value and pipe it directly into `base64 -d`:

```bash
# Direct extraction with exiftool
exiftool -s3 -AttributionURL ukn_reality.jpg | base64 -d
echo ""

# Zero-dependency fallback: parse XMP attribute bytes directly with Python
python3 - <<'EOF'
import base64, re
raw = open("ukn_reality.jpg", "rb").read()
match = re.search(rb'attributionURL="([^"]+)"', raw)
if match:
    print(base64.b64decode(match.group(1)).decode("utf-8"))
EOF
```

Both commands decode the payload to `picoCTF{ME74D47A_HIDD3N_...}`.

### Subtle Failure Modes to Watch For
- **Element vs. attribute XMP syntax:** Adobe XMP permits tools to serialize the same property either as an XML attribute (`cc:attributionURL="..."`) or as a child element (`<cc:attributionURL>...</cc:attributionURL>`). A quick regex on `attributionURL="` misses child-element serialization, whereas `exiftool` normalizes both.
- **UTF-16 XMP or `ExtendedXMP`:** While UTF-8 is standard, XMP supports UTF-16 packets, which causes plain ASCII `strings` or naive byte regexes to miss the text completely.

---

## Production Pipeline Hardening & Detection

In production web engineering and SOC triage, image metadata introduces two concrete risks:

1. **OSINT & PII Leakage:** User-uploaded photos frequently carry GPS coordinates, device serial numbers, camera timestamps, and internal editor paths inside EXIF/XMP blocks. Stripping tags locally with `exiftool -all= -overwrite_original photo_clean.jpg` removes every metadata segment while leaving the compressed DCT pixel blocks intact. For server-side upload pipelines, **re-encoding untrusted images** inside an isolated worker (`libvips` with `strip=True`, or Pillow recreating a fresh `Image` from pixel data while preserving only validated ICC color profiles) ensures no hidden tags survive.
2. **Parser Exploits & Metadata-Borne Payloads:** Threat actors have embedded PowerShell stagers, C2 configuration URLs, and polyglot archives inside `APP1`/`COM` segments—or crafted malformed 16-bit segment lengths to trigger heap overflows in legacy native image parsers (`libexif`, `libjpeg`, ImageMagick). Never treat magic bytes (`FF D8 FF`) alone as proof of a safe file: sandbox decoding workers in low-privilege containers, cap maximum image dimensions before decoding to block pixel-flood DoS, and scan extracted XMP or comment blocks with YARA rules for suspicious Base64 or script patterns during upload ingestion.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/leviathan/sui.gif)
