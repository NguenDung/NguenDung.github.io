---
title: "TryHackMe — OhSINT: EXIF Metadata Privacy & Public Footprint Reduction"
description: "Stripping GPS/camera EXIF tags automatically during image upload pipelines — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-10-30"
slug: "thm-osint-ohsint-and-exif-metadata-hygiene"
category: "Forensics"
series: "tryhackme"
seriesOrder: 28
difficulty: "Beginner"
tags: ["tryhackme", "forensics", "steganography", "recon"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 5
---

Cropping a whiteboard or badge out of a phone photo feels safe until you inspect the JPEG's `APP1` segment and pull out the original, uncropped preview still sitting inside `IFD1` (`ThumbnailImage`). **TryHackMe — OhSINT** starts from that exact blind spot: a single image file with zero active scanning turns into a chain of passive pivots across public handles, wireless geolocation logs, and forgotten repository metadata.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## Passive Attribution From One Image Header

In OhSINT, you are handed one JPEG and nothing else. Before touching a web browser, reading its structured headers with `exiftool` surfaces the author and coordinate tags embedded directly inside the file:

```bash
$ exiftool WindowsXP_1551719014755.jpg
ExifTool Version Number         : 12.76
File Name                       : WindowsXP_1551719014755.jpg
Image Size                      : 1920x1080
XMP Toolkit                     : Image::ExifTool 11.27
Copyright                       : OWoodflint
GPS Latitude Ref                : North
GPS Longitude Ref               : West
GPS Latitude                    : 54 deg 17' 41.27" N
GPS Longitude                   : 2 deg 15' 1.33" W
```

From those nine lines alone, a passive investigator pivots without sending a single packet to any target infrastructure:

- **Handle reuse:** Querying the `Copyright` value (`OWoodflint`) across public developer and social platforms links an X/Twitter account, a GitHub profile, and a personal static site.
- **BSSID and wireless geolocation:** A router BSSID mentioned in a public post can be correlated on WiGLE against the approximate region from the EXIF GPS tags to narrow down a physical location passively—turning a static MAC identifier into street-level coordinates without touching any target network.
- **Public git history:** Even when someone removes a secret or email from a live webpage, `git log -p` and commit author headers (`Author:` / `Committer:`) preserve historical addresses and drafts indefinitely unless history is rewritten and rotated.

Notice also why byte-pattern string scrubbers fail on metadata: XMP blocks embed arbitrary XML namespaces (`dc:creator`, `photoshop:History`), so deleting only `GPSLatitude` leaves creator strings and edit timestamps intact inside the same `APP1` packet.

---

## Container Anatomy: Where Image Formats Hide Metadata

Modern image formats carry far more than raw pixel buffers. Every container defines dedicated auxiliary segments that survive casual renaming or resizing if your pipeline does not decode and re-encode pixels cleanly:

```text
JPEG Byte Stream:
+------+----------------+----------------+------+------+-----------+------+
| SOI  | APP1 (EXIF/XMP)| APP2 (ICC Prof)| DQT  | SOF0 | SOS + Scan| EOI  |
| FFD8 | GPS, IFD1 Thumb| sRGB / P3      |      |      | Compressed| FFD9 |
+------+----------------+----------------+------+------+-----------+------+
```

- **JPEG (`APP1` / `APP13`):** Stores TIFF-structured EXIF directories (`IFD0`, `ExifIFD`, `GPSInfoIFD`, and `IFD1` embedded thumbnails), IPTC press tags, and XML-encoded XMP edit history (`Photoshop`, `Lightroom`, camera firmware). Smartphones encode GPS coordinates inside `GPSInfoIFD` as three unsigned `RATIONAL` pairs (degrees, minutes, seconds) alongside `GPSDateStamp`, `GPSTimeStamp`, and even `GPSImgDirection` compass bearings, while `ExifIFD` tags like `Make`, `Model`, `LensModel`, `BodySerialNumber`, and `ImageUniqueID` can link completely separate anonymous uploads back to the same physical camera.
- **PNG (`tEXt`, `zTXt`, `iTXt`, `eXIf`):** Carries plain or zlib-compressed key-value chunks—screenshots and design exports frequently embed software names, timestamps, or build strings inside `tEXt` chunks, while newer editors write a full `eXIf` chunk.
- **WebP / HEIC and non-raster assets:** RIFF and ISO-BMFF containers store `EXIF` and `XMP ` boxes separately from the VP8/HEVC bitstream, meaning naive JPEG-only cleaners skip them completely. The same metadata leakage applies to SVG `<metadata>` blocks and PDF `Author`/`Producer` dictionaries attached to incident reports.

Where an image gets published matters just as much as how it was exported. Major social platforms typically re-encode uploads and strip `APP1` blocks on ingestion, whereas static site generators (files dropped straight into `public/` or `assets/`), self-hosted WordPress media libraries serving original attachments, and raw files committed to GitHub repositories preserve every EXIF and PNG chunk byte-for-byte.

Always check whether a file hides an intact pre-crop preview inside `IFD1` before sharing screenshots or incident artifacts:

```bash
# Inspect all grouped metadata tags and extract any embedded thumbnail for audit
$ exiftool -G1 -a -s suspect_photo.jpg
$ exiftool -b -ThumbnailImage suspect_photo.jpg > extracted_thumb.jpg
```

---

## Edge Cases in Automated Upload Sanitization

Telling contributors to "strip file properties manually" fails every time under deadline pressure. Media pipelines should scrub metadata server-side before writing uploads to object storage—while avoiding two common implementation bugs:

1. **Sideways portrait photos:** Phones store rotation in EXIF `Orientation` (`6` or `8`) rather than rotating raw pixels. Stripping EXIF tags before transposing pixels makes vertical images render sideways.
2. **Washed-out colors:** Dropping `APP2` (`ICC_Profile`) along with `APP1` discards Display P3 or AdobeRGB color calibration, distorting skin tones and UI screenshots.

With `exiftool` in a static site build or CLI hook, strip all tags while selectively copying `ICC_Profile` back after baking orientation:

```bash
$ exiftool -all= -tagsFromFile @ -ICC_Profile -overwrite_original ./public/uploads/*.jpg
$ exiftool -G1 -a -s ./public/uploads/avatar.jpg
[System]        FileName                        : avatar.jpg
[File]          ImageWidth                      : 1024
[File]          ImageHeight                     : 1024
[ICC_Profile]   ProfileDescription              : sRGB IEC61966-2.1
```

In Python web backends (`FastAPI` or `Django`), apply `ImageOps.exif_transpose()` first, convert to an explicit pixel mode, and save without passing `exif=`:

```python
from io import BytesIO
from PIL import Image, ImageOps

def sanitize_uploaded_image(raw_bytes: bytes, output_format: str = "JPEG") -> bytes:
    with Image.open(BytesIO(raw_bytes)) as img:
        # Bake EXIF Orientation into pixel layout before dropping metadata
        normalized = ImageOps.exif_transpose(img).convert("RGB")
        icc_profile = img.info.get("icc_profile")

        out = BytesIO()
        save_kwargs = {"format": output_format, "quality": 88, "optimize": True}
        if icc_profile:
            save_kwargs["icc_profile"] = icc_profile
        normalized.save(out, **save_kwargs)
        return out.getvalue()
```

Note that `Pillow` also drops PNG `tEXt` and `eXIf` chunks when saving without a `pnginfo=` argument, making full pixel re-encoding safer than selective tag deletion across mixed formats.

---

## Reducing Public Footprint in Engineering Workflows

- **Automate CI and upload gates:** Reject builds or uploads if any asset still carries `GPS*`, `Copyright`, `Artist`, `Software`, or `ThumbnailImage` tags:

```bash
# Check assets recursively for leftover attribution or GPS tags
exiftool -r -if '$GPSLatitude or $Copyright or $Artist or $ThumbnailImage' -p '$Directory/$FileName' ./public/assets/
```

- **Audit git author metadata:** Configure a `noreply` commit address and inspect `git log --format="%ae %ce" | sort -u` before making any lab or personal repository public.
- **Disable geotagging at capture time:** Turn off camera **Location Tags** on work phones and incident-response laptops so sensitive field photos never record coordinates in the first place.
- **Compartmentalize operational handles:** Avoid reusing personal usernames, avatars, or workstation hostnames across training labs, public code hosts, and social profiles.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/binary/sui.gif)
