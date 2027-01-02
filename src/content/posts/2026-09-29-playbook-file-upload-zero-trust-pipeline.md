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
readingTime: 5
---

Konmachi — **SuiiKawaii** here! ☄️📚 Accepting user uploads—avatars, invoices, diagnostic archives—looks routine until an attacker uploads an HTML-disguised PNG, an SVG carrying inline JavaScript, or a polyglot archive that hijacks your main origin. Let's design a zero-trust file upload pipeline that neutralizes payloads structurally before any user or internal service ever touches them.

![Suisei Intro](/assets/images/homelab/Suiw.gif)

---

## 1. Architecture & Threat Model

Never treat uploaded bytes as passive static assets. Browsers sniff MIME types, image parsers invoke external delegates, and archive extractors follow symlinks. A resilient pipeline isolates untrusted bytes across two separate storage zones and a stateless processing worker:

1. **Ingress Zone (`quarantine` bucket):** Accepts pre-signed uploads directly to object storage—never to the application server's local disk—under strict content-length policies, short-lived signatures, and randomized UUID object keys. Keeping untrusted bytes off web application servers prevents local path-traversal writes and disk exhaustion before validation even begins.
2. **Sanitization Worker (ephemeral container, no internet egress):** Streams bytes from quarantine inside a read-only root filesystem with strict `ulimit` memory caps, verifies magic signatures, scans with ClamAV, and **re-encodes** images or flattens PDFs into clean new files rather than passing original bytes through. If a parser crashes on malformed input, the ephemeral container dies harmlessly without exposing lateral network access.
3. **Delivery Zone (`clean-assets` bucket on an isolated domain):** Serves verified artifacts from a distinct origin (e.g., `usercontent.example-sandbox.net`) with locked-down response headers so no cookie, `localStorage`, or same-origin script capability is shared with the main application domain.

---

## 2. Why Naive Upload Filters Break

- **Trusting `Content-Type` or filenames:** Both are attacker-controlled strings. Double extensions (`shell.php.jpg`), uppercase tricks, or trailing spaces fool naive regex checks.
- **Accepting SVG as an "image":** SVG is XML and natively executes `<script>` and `onload=` event handlers when rendered inline on your primary origin. Treat SVG as active code unless rendered through an isolated sandbox domain or rasterized to PNG.
- **Checking magic bytes without re-encoding:** A polyglot JPEG can start with valid `FF D8 FF` bytes and still embed executable scripts, malicious EXIF comments, or appended ZIP/PHAR archives after the EOI (`FF D9`) marker.
- **Unbounded archive extraction:** A 42 KB ZIP bomb expands to gigabytes in memory, while Zip-Slip entries (`../../etc/cron.d/pwn`) or symlinks escape extraction directories.

---

## 3. Concrete Reference Implementation

### A. Magic-Byte Validation & Destructive Re-Encoding

The safest way to strip EXIF payloads, steganographic trailers, and polyglot chunks from raster images is decoding pixels into memory and writing a brand-new image file with Pillow:

```python
import io
import zipfile
from pathlib import Path, PurePosixPath
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 25_000_000  # Mitigate decompression bombs
ALLOWED_IMAGE_FORMATS = {"PNG", "JPEG", "WEBP"}

def sanitize_raster_image(raw_bytes: bytes) -> tuple[bytes, str]:
    with Image.open(io.BytesIO(raw_bytes)) as img:
        if img.format not in ALLOWED_IMAGE_FORMATS:
            raise ValueError(f"Disallowed image format: {img.format}")

        # Apply EXIF orientation before dropping all metadata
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
            # Reject symlinks (Unix mode 0o120000 in upper 16 bits of external_attr)
            if (info.external_attr >> 16) & 0o170000 == 0o120000:
                raise ValueError(f"Symlink entry blocked: {info.filename}")

            rel = PurePosixPath(info.filename)
            if rel.is_absolute() or ".." in rel.parts:
                raise ValueError(f"Path traversal entry blocked: {info.filename}")

            extracted_bytes += info.file_size
            if extracted_bytes > max_total_bytes:
                raise ValueError("Archive exceeds maximum uncompressed quota")

            target = (dest_resolved / rel).resolve()
            if not target.is_relative_to(dest_resolved):
                raise ValueError("Resolved path escaped sandbox root")
```

### B. ClamAV Stream Scanning & PDF Flattening

Run `clamd` as a sidecar or dedicated scanning service with fresh signatures (`freshclam`), and flatten untrusted PDFs with `qpdf` or rasterization when interactive forms/JS are not required:

```bash
# Stream untrusted artifact through clamd without touching host filesystem paths
clamdscan --stream --no-summary /quarantine/7b8e1c92.bin

# Strip unreferenced objects, linearize, and inspect PDF actions in sandbox
qpdf --warning-exit-0 --linearize /quarantine/doc.pdf /clean/doc-clean.pdf
```

### C. Isolated Delivery Origin (`nginx`)

Serve clean downloads from a **separate domain** (`usercontent.example-sandbox.net`) that carries zero session cookies and locks down browser rendering:

```nginx
server {
    listen 443 ssl http2;
    server_name usercontent.example-sandbox.net;

    add_header X-Content-Type-Options "nosniff" always;
    add_header Content-Security-Policy "default-src 'none'; sandbox" always;
    add_header Cross-Origin-Resource-Policy "cross-origin" always;

    location /artifacts/ {
        # Force download for non-image formats such as PDF/XML/HTML
        if ($request_uri ~* "\.(pdf|html|htm|svg|xml|txt)$") {
            add_header Content-Disposition "attachment" always;
        }
        alias /srv/clean-assets/;
    }
}
```

---

## 4. Verification & Lab Checks

Test your quarantine and delivery pipeline in a local lab using benign industry-standard probes—the EICAR antivirus test string and a harmless SVG script probe:

```bash
# 1. Verify ClamAV rejects EICAR test payload in quarantine
printf 'X5O!P%%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*\n' > /tmp/eicar.txt
clamdscan --stream --no-summary /tmp/eicar.txt
# stream: Win.Test.EICAR_HDB-1 FOUND

# 2. Verify isolated delivery headers on clean PDF endpoint
curl -sI https://usercontent.example-sandbox.net/artifacts/invoice-1042.pdf | grep -iE 'content-security-policy|x-content-type|content-disposition'
# content-security-policy: default-src 'none'; sandbox
# x-content-type-options: nosniff
# content-disposition: attachment
```

---

## 5. Production Checklist

- **Decouple ingress from compute:** Use short-lived pre-signed URLs so large uploads never exhaust web worker threads.
- **Assign opaque UUID object keys:** Never pass user-supplied filenames into filesystem paths, `Content-Disposition` headers without RFC 5987 escaping, or database keys.
- **Cap pixel dimensions and compression ratios** before decoding images or archives to prevent OOM DoS.
- **Keep `clean-assets` on a separate apex/domain** (not just a subdomain if cookies are scoped to `.example.com`) so no cookie or DOM trust boundary is shared.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)
