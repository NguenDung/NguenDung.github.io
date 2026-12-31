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
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! Back in our Forensics notebook with **picoCTF 2024 — CanYouSee**, a crisp beginner challenge that proves how much structured data can hide right beside ordinary JPEG pixels without changing a single visible color.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

## Challenge Context

The challenge prompt gives a minimal hint:

> *"How about some hide and seek? Download this file and find the flag."*

Downloading the artifact gives you an archive named `unknown.zip`. Extracting it yields a single JPEG photograph, `ukn_reality.jpg`. Visually, the photo looks completely unremarkable, which is the classic cue in CTF Forensics to stop staring at the rendered image and start inspecting the file container, headers, and embedded metadata segments.

---

## Initial Recon & JPEG Container Inspection

Before reaching for specialized steganography tools like `steghide` or `zsteg` (which only applies to PNG/BMP files anyway), always establish file type integrity and check for appended archives or unusual headers.

```bash
unzip unknown.zip
sha256sum ukn_reality.jpg
file ukn_reality.jpg
binwalk ukn_reality.jpg
```

Running `file` confirms `ukn_reality.jpg` is standard `JPEG image data, JFIF standard 1.01`, and `binwalk` shows no concatenated ZIP or PNG trailers hiding after the JPEG End-of-Image (`FF D9`) marker. That narrows our focus directly to JPEG application segments (`APP0`–`APP15`) where EXIF, IPTC, XMP, and comment blocks live.

---

## Under the Hood: How XMP Metadata Lives Inside JPEG Segments

A JPEG file is a stream of binary segments, each starting with a two-byte marker (`0xFF` followed by a segment type byte) and a 16-bit big-endian length field:

- **`FF D8` (SOI):** Start of Image.
- **`FF E0` (APP0):** JFIF header containing resolution and aspect ratio metadata.
- **`FF E1` (APP1):** Used for **EXIF** data (`Exif\0\0`) and **XMP** packets (`http://ns.adobe.com/xap/1.0/\0` followed by UTF-8 RDF/XML).
- **`FF FE` (COM):** Plain-text JPEG comment block.

Unlike raw pixel LSB steganography, **XMP (Extensible Metadata Platform)** stores arbitrary key-value XML properties such as `dc:creator`, `photoshop:Credit`, `xmpRights:UsageTerms`, and `cc:attributionURL`. Because image viewers silently ignore unknown or non-rendering XMP attributes, an author—or an attacker staging dead-drop configuration strings—can embed Base64 payloads inside standard Creative Commons or Dublin Core fields while keeping the image completely valid.

---

## Step-by-Step Extraction & Verification

Let's dump every metadata tag grouped by namespace using `exiftool` with `-G1` (group name), `-a` (allow duplicates), and `-s` (short tag names):

```bash
exiftool -G1 -a -s ukn_reality.jpg
```

Near the bottom of the output, alongside ordinary JFIF and file-system fields, the `[XMP-cc]` block stands out immediately:

```text
[File]          FileType                        : JPEG
[File]          MIMEType                        : image/jpeg
[JFIF]          JFIFVersion                     : 1.01
[JFIF]          ResolutionUnit                  : inches
[XMP-cc]        AttributionURL                  : cGljb0NURntNRTc0RDQ3QV9ISUREM05f...==
[Composite]     ImageSize                       : 4308x2875
```

Look closely at the prefix `cGljb0NURnt` and the trailing `==` padding. In Base64, every 3 ASCII bytes map to 4 Base64 characters:
- `pic` (`0x70 0x69 0x63`) encodes to `cGlj`
- `oCT` (`0x6f 0x43 0x54`) encodes to `b0NU`
- `F{` (`0x46 0x7b` + next byte) starts with `Rnt`

Recognizing `cGljb0NURnt` on sight as `picoCTF{` is a massive time-saver across Forensics and Misc challenges. Let's extract only the raw value of `AttributionURL` with `-s3` (no tag name, value only) and pipe it cleanly into `base64 -d`:

```bash
# Clean one-liner using exiftool + coreutils
exiftool -s3 -AttributionURL ukn_reality.jpg | base64 -d
echo ""

# Fallback if exiftool is not installed: extract the XMP RDF attribute via Python
python3 - <<'EOF'
import base64, re
raw = open("ukn_reality.jpg", "rb").read()
match = re.search(rb'attributionURL="([^"]+)"', raw)
if match:
    print(base64.b64decode(match.group(1)).decode("utf-8"))
EOF
```

Both methods recover the plaintext flag (`picoCTF{ME74D47A_HIDD3N_...}`), confirming the payload sat inside the `cc:attributionURL` XML attribute of the APP1 XMP segment.

---

## Hardening & Key Takeaways

In real-world incident response and privacy engineering, EXIF and XMP metadata cause two distinct problems:

1. **Unintended OSINT Leakage:** Smartphones and cameras routinely embed GPS coordinates, lens serial numbers, device hostnames, and software build versions. Before publishing user-uploaded photos on a web app or blog, strip non-essential metadata server-side.
2. **Metadata-Borne Payloads & Polyglots:** Threat actors have hidden C2 URLs, PowerShell stagers, and configuration blobs inside XMP/EXIF fields to bypass naive MIME-type checks. Never trust metadata strings from untrusted uploads without strict schema validation or re-encoding.

```bash
# Strip all EXIF, IPTC, and XMP tags in-place (keeps pixels intact)
exiftool -all= -overwrite_original photo_clean.jpg

# Verify only baseline container tags remain
exiftool -G1 -s photo_clean.jpg
```

For production web uploads, re-encoding images through an isolated worker (`libvips` or Pillow with explicit profile stripping, preserving only ICC color profiles if needed) eliminates both hidden XMP tags and malformed segment parser bugs at once.

---

## Thanks for reading!

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
