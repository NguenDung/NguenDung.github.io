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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Most people worry about what appears *inside* a photo, forgetting that every modern JPEG quietly carries dozens of structured metadata headers right beneath the surface. **TryHackMe — OhSINT** demonstrates how one seemingly harmless image file is enough to pivot across social handles, public Wi-Fi geolocation databases, and personal repositories—all completely passively.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## Anatomy of a Passive OSINT Pivot

In OhSINT, you receive nothing more than a single JPEG image. Before touching any active web endpoint, running `exiftool` exposes the hidden attribution layer baked directly into the file's EXIF/XMP blocks:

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

From that single output, an investigator can pivot cleanly using open-source telemetry:

1. **Handle correlation:** Searching the `Copyright` string (`OWoodflint`) across public platforms surfaces matching X/Twitter posts, a public GitHub profile, and a personal blog.
2. **Wireless geolocation pivot:** A BSSID leaked in a public post can be queried on WiGLE alongside the EXIF GPS region to resolve an approximate physical neighborhood without sending a single packet to the target.
3. **Repository & commit history hygiene:** Old commits or static blog source files frequently retain forgotten email addresses, drafts, or API test strings long after a page is edited.

---

## How EXIF, XMP, and IPTC Leak Silent Identifiers

Cameras, smartphones, and desktop editors attach three main metadata containers inside images (`JPEG`, `PNG`, `WebP`, `HEIC`):

- **EXIF:** Hardware make/model, lens serial number, shutter settings, sub-second timestamps, timezone offsets, and precise GPS coordinates (`GPSLatitude`, `GPSLongitude`, `GPSAltitude`).
- **XMP / IPTC:** Author/copyright strings (`Artist`, `Copyright`, `Creator`), software version (`Photoshop`, `Lightroom`), and edit history.
- **Embedded thumbnails (`ThumbnailImage`):** Many cameras store a smaller pre-crop preview inside the EXIF header. Cropping out a whiteboard or license plate without scrubbing EXIF can leave the **uncropped original** tucked inside `ThumbnailImage`!

---

## Automating Metadata Scrubbing in Upload Pipelines

Relying on users to manually "Remove Properties and Personal Information" before uploading avatars, bug-report screenshots, or blog images fails consistently. Media-upload backends should strip all non-visual metadata server-side before writing to object storage.

For CLI workflows or static site asset pipelines, `exiftool` strips every EXIF, XMP, IPTC, and thumbnail block while preserving the ICC color profile so photos don't wash out:

```bash
$ exiftool -all= -tagsFromFile @ -ICC_Profile -overwrite_original ./public/uploads/*.jpg
$ exiftool -G1 -a -s ./public/uploads/avatar.jpg
[System]        FileName                        : avatar.jpg
[File]          ImageWidth                      : 1024
[File]          ImageHeight                     : 1024
[ICC_Profile]   ProfileDescription              : sRGB IEC61966-2.1
```

In Python web backends (`FastAPI`/`Django`/`Flask`), never trust `PIL.Image.save()` alone without watching orientation! Smartphones record rotation in the EXIF `Orientation` tag—stripping EXIF blindly makes portrait photos render sideways. Apply `ImageOps.exif_transpose()` first, then re-encode pixel data cleanly without passing an `exif=` payload:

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

---

## Public Footprint Reduction Checklist

- **Enforce upload sanitization:** Re-encode or strip all user-uploaded `JPEG`/`PNG`/`WebP`/`HEIC` assets in CI or object-storage ingestion hooks, and add a unit test asserting zero `GPS*`, `Artist`, `Software`, or `ThumbnailImage` tags remain.
- **Audit git author metadata:** Configure a `noreply` commit address and verify `git log --format="%ae"` before publishing public repositories or static sites.
- **Separate personal & operational identities:** Never reuse personal handles, avatars, or device hostnames across lab accounts, public repos, and social media.
- **Disable geotagging at the source:** Turn off **Location Tags** in mobile camera settings for work or incident-response devices so sensitive site photos never capture coordinates in the first place.

```bash
# Quick CI gate: fail build if any tracked image still contains GPS or Author EXIF tags
exiftool -r -if '$GPSLatitude or $Copyright or $Artist' -p '$Directory/$FileName' ./public/assets/
```

---

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
