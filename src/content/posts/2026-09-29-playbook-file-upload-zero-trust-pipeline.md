---
title: "Zero-Trust File Upload Pipeline: Re-Encoding, ClamAV & Isolated Domains"
description: "Safely accepting PDFs, images, and archives without XSS or RCE risk — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-09-21"
slug: "playbook-file-upload-zero-trust-pipeline"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "web", "file-upload", "polyglot"]
featured: false
comments: true
readingTime: 6
---

A file-upload endpoint is never just moving passive bytes. Every time an app accepts an avatar, invoice PDF, or diagnostic ZIP, it feeds untrusted input straight into three separate attack surfaces: backend image and archive parsers, cloud/filesystem storage layers, and the browser rendering engine that opens those bytes later.

If your defense stops at checking `Content-Type`, inspecting the first four magic bytes, or saving files to `/var/www/uploads`, a single polyglot file or inline SVG can still execute JavaScript on your primary origin or overwrite files outside the target directory. Treating every upload as hostile until structurally rebuilt closes those gaps cleanly.

![Suisei Intro](/assets/images/homelab/Suiw.gif)

---

## Isolating Untrusted Bytes Across Three Zones

The cleanest way to eliminate local path traversal, parser lateral movement, and same-origin XSS at once is splitting upload handling into three decoupled zones:

```text
  Client Browser
        |  (1) Presigned PUT, strict Content-Length, opaque UUID key
        v
+-------------------------+
| Zone 1: Quarantine      |  <-- Private bucket, public GetObject denied
| Object Storage          |      Raw user bytes never touch app-server disk
+-------------------------+
        |
        v
+-------------------------+
| Zone 2: Sanitizer Pod   |  <-- Ephemeral container, no internet egress,
| (Read-only rootfs)      |      ulimit memory cap, ClamAV + re-encode/flatten
+-------------------------+
        |
        v
+-------------------------+
| Zone 3: Clean Delivery  |  <-- Separate eTLD+1 domain (no shared cookies),
| Isolated Origin         |      nosniff + sandbox CSP + forced attachment
+-------------------------+
```

Keeping raw uploads off application web workers via short-lived presigned URLs avoids tying up threads on slow uploads and removes local disk-write bugs altogether. Running the sanitizer inside an ephemeral container with zero outbound network access ensures that even if a malformed TIFF or PDF triggers a native parser memory corruption bug, the blast radius dies with the container.

Separating storage zones also simplifies access-control audits. Your main application API only ever issues upload grants to the quarantine bucket and read URLs pointing at the clean delivery origin—no single service principal needs both public upload exposure and direct read access to unverified internal objects. That strict split stops cross-user race conditions where a second request guesses or polls a freshly uploaded key before antivirus and re-encoding finish.

---

## Where Traditional Upload Checks Quietly Fail

Most upload vulnerabilities come from checking metadata instead of rebuilding the underlying data structure:

- **Trusting `Content-Type` or extensions:** Request headers and filenames are trivially forged. Double extensions (`avatar.php.jpg`), null bytes in older stacks, trailing dots on Windows, or semicolon path parameters fool naive allowlists.
- **Accepting SVG as an ordinary image:** SVG is XML, not a raster bitmap. Rendered inline on your primary origin, `<svg onload="fetch(...)">` executes JavaScript with full access to your app's DOM and non-`HttpOnly` storage. Either rasterize SVGs to PNG inside a sandbox or serve them strictly under an isolated sandbox domain with `Content-Disposition: attachment`.
- **Checking magic bytes without re-encoding:** A JPEG starts with `FF D8 FF` and ends with the End-of-Image marker `FF D9`. An attacker can craft a polyglot that passes magic-byte inspection while embedding malicious EXIF metadata, HTML/script tags inside PNG `tEXt`/`iTXt` chunks, or an entire ZIP/PHAR archive appended after `FF D9`.
- **Unbounded decompression and archive traversal:** A 42 KB ZIP bomb or a 1x1 PNG header claiming `65535 x 65535` pixels can OOM-kill a worker in milliseconds. Archive extractors that omit symlink checks (`0o120000`) or `..` traversal guards fall to Zip-Slip directory escapes.

---

## Structural Sanitization: Re-Encoding, ClamAV, and Isolated Delivery

### Magic-Byte Inspection & Destructive Raster Re-Encoding

The surest way to strip steganographic trailers, malicious PNG text chunks, and EXIF payloads from raster uploads is decoding pixels into a fresh canvas in memory and writing a brand-new image file. Notice `Image.MAX_IMAGE_PIXELS` caps pixel allocation before decoding, and `safe_extract_zip` blocks symlinks, traversal paths, and cumulative uncompressed size bombs:

```python
import io
import zipfile
from pathlib import Path, PurePosixPath
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 25_000_000  # Block pixel-dimension decompression bombs
ALLOWED_IMAGE_FORMATS = {"PNG", "JPEG", "WEBP"}

def sanitize_raster_image(raw_bytes: bytes) -> tuple[bytes, str]:
    with Image.open(io.BytesIO(raw_bytes)) as img:
        if img.format not in ALLOWED_IMAGE_FORMATS:
            raise ValueError(f"Disallowed image format: {img.format}")

        # Apply EXIF orientation first, then discard all EXIF/tEXt/iTXt chunks
        normalized = ImageOps.exif_transpose(img)
        clean = Image.new(normalized.mode, normalized.size)
        clean.putdata(list(normalized.getdata()))

        out = io.BytesIO()
        target_fmt = "PNG" if img.format == "PNG" else "JPEG"
        clean.save(out, format=target_fmt, optimize=True)
        return out.getvalue(), target_fmt.lower()

def safe_extract_zip(zip_path: Path, dest_dir: Path, max_total_bytes: int = 50_000_000) -> None:
    dest_resolved = dest_dir.resolve()
    extracted_bytes = 0

    with zipfile.ZipFile(zip_path, "r") as zf:
        for info in zf.infolist():
            # Reject symlinks (Unix S_IFLNK 0o120000 in upper 16 bits of external_attr)
            if (info.external_attr >> 16) & 0o170000 == 0o120000:
                raise ValueError(f"Symlink entry blocked: {info.filename}")

            rel = PurePosixPath(info.filename)
            if rel.is_absolute() or ".." in rel.parts:
                raise ValueError(f"Path traversal entry blocked: {info.filename}")

            extracted_bytes += info.file_size
            if extracted_bytes > max_total_bytes:
                raise ValueError("Archive exceeds uncompressed size quota")

            target = (dest_resolved / rel).resolve()
            if not target.is_relative_to(dest_resolved):
                raise ValueError("Resolved path escaped sandbox root")
            zf.extract(info, dest_resolved)
```

One edge case with `info.file_size` in ZIP files: a forged central-directory header can lie about uncompressed size! In production, read each entry in bounded chunks (`zf.open(info).read(chunk_size)`) and count actual decompressed bytes rather than trusting header metadata alone. Similarly, avoid calling generic ImageMagick (`convert`) delegates on untrusted files unless you lock down `policy.xml` completely—in-memory libraries like Pillow or `libvips` with explicit format allowlists eliminate whole classes of ghostscript and SVG delegate bugs.

### ClamAV Stream Scanning & PDF Sanitization

Run `clamd` with fresh signatures (`freshclam`) and stream bytes directly over a socket or pipe so untrusted filenames never hit host paths. Keep in mind that `qpdf --linearize` normalizes PDF structure and strips unreferenced objects, **not** active PDF features such as `/JavaScript`, `/OpenAction`, `/Launch`, or external `/URI` annotations. When interactive forms aren't needed, strip action dictionaries during preprocessing, rasterize preview thumbnails to PNG inside the sandbox, and force `Content-Disposition: attachment` on the raw PDF download:

```bash
# Stream untrusted artifact through clamd without relying on filename extensions
clamdscan --stream --no-summary /quarantine/7b8e1c92.bin

# Linearize PDF and inspect for active JavaScript/OpenAction triggers inside sandbox
qpdf --warning-exit-0 --linearize /quarantine/doc.pdf /clean/doc-clean.pdf
```

### Atomic Promotion & Isolated Delivery Origin (`nginx`)

Never mark an upload as available in your database until ClamAV scanning, structural re-encoding, and metadata persistence all succeed atomically—and configure an object-storage lifecycle rule to purge orphaned quarantine objects after 24 hours. Finally, never serve user uploads from `uploads.example.com` if your session cookies carry `Domain=.example.com`—a subdomain still shares cookies and `document.domain` heritage! Host clean artifacts on a completely separate apex domain (`example-usercontent.net`) with strict browser headers:

```nginx
server {
    listen 443 ssl http2;
    server_name example-usercontent.net;

    add_header X-Content-Type-Options "nosniff" always;
    add_header Content-Security-Policy "default-src 'none'; sandbox" always;
    add_header Cross-Origin-Resource-Policy "cross-origin" always;

    location /artifacts/ {
        # Force download for non-image formats such as PDF/XML/HTML/SVG
        if ($request_uri ~* "\.(pdf|html|htm|svg|xml|txt)$") {
            add_header Content-Disposition "attachment" always;
        }
        alias /srv/clean-assets/;
    }
}
```

---

## Lab Verification: EICAR, Polyglot & Header Probes

Verify every defense stage in staging or a local lab using benign probes—the standard EICAR test string, a JPEG with trailing bytes after `FF D9`, and HTTP header assertions:

```bash
# 1. Confirm ClamAV flags EICAR via stream scan
printf 'X5O!P%%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*\n' > /tmp/eicar.txt
clamdscan --stream --no-summary /tmp/eicar.txt
# stream: Win.Test.EICAR_HDB-1 FOUND

# 2. Confirm re-encoding strips trailing bytes / EXIF metadata from a test JPEG
exiftool -All= -o /dev/null /clean/7b8e1c92.jpg || python3 -c "
from PIL import Image; print(Image.open('/clean/7b8e1c92.jpg').info)
"

# 3. Verify delivery headers on isolated origin
curl -sI https://example-usercontent.net/artifacts/invoice-1042.pdf | grep -iE 'content-security-policy|x-content-type|content-disposition'
```

---

## Production Hardening & Detection Signals

- **Enforce presigned upload bounds:** Lock `content-length-range` and an opaque UUID object key in the presigned policy; store the original filename only as sanitized database metadata (escaped via RFC 5987 if ever surfaced in `Content-Disposition`).
- **Keep quarantine non-public:** Verify bucket IAM/ACLs block any `GetObject` outside the sanitizer worker role so unverified uploads are never fetched directly.
- **Alert on pipeline anomalies:** Log every `clamd` `FOUND` signature, worker OOM kill, and magic-byte mismatch (`extension != detected_format`) to your SIEM—repeated polyglot or bomb attempts against `/upload` are reliable indicators of active exploitation probing.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)
