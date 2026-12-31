---
title: "picoCTF 2022 — Redaction Gone Wrong"
description: "Document forensics walkthrough for picoCTF 2022 Redaction Gone Wrong: extracting improperly redacted text underneath PDF black boxes using pdftotext."
pubDate: "2026-05-03"
slug: "picoctf-2022-redaction-gone-wrong"
category: "Forensics"
series: "picoctf"
seriesOrder: 16
difficulty: "Beginner"
tags: ["picoctf", "forensics", "bash-cli", "recon"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! Drawing a black rectangle over sensitive text in a PDF editor looks super convincing on screen — right up until someone hits `Ctrl+A` or runs `pdftotext`. In **picoCTF 2022 — Redaction Gone Wrong**, we will inspect `Financial_Report_for_ABC_Labs.pdf`, look inside the decompressed PDF drawing stream to see *why* visual blackouts fail, and review how real document sanitization works.

![Suisei](/assets/images/picoctf/suisei-8.gif)

---

## Challenge Context

You download `Financial_Report_for_ABC_Labs.pdf`, a one-page financial report where sensitive lines appear covered by thick black bars. Visually, the confidential values look completely censored — yet all the original text objects are still sitting intact inside the PDF structure.

---

## Root Cause: How PDF Content Streams Layer Text & Shapes

A PDF is not a flattened raster image; it is a **structured vector object graph** composed of numbered objects (`obj ... endobj`) and compressed page content streams (`/FlateDecode`). When someone attempts to "redact" a PDF by drawing a black box or highlighter rectangle over text in a basic viewer or word processor, the exporter simply appends graphics operators *after* the text operators inside the same page stream:

```text
BT
  /F1 11 Tf
  72 640 Td
  (picoCTF{C4n_Y0u_S33_m3_fully}) Tj
ET
0 0 0 rg
70 636 185 14 re f
```

Notice what happens when a PDF renderer executes those instructions sequentially:
1. **`BT ... ET` (Begin/End Text):** Selects font `/F1`, moves the text cursor, and draws the literal glyph string `(picoCTF{...}) Tj`.
2. **`0 0 0 rg` + `re f`:** Sets the RGB fill color to black (`0 0 0`) and paints a filled rectangle (`re f`) directly over the exact same `(x, y)` coordinates.

On screen, the black box hides the characters visually — but the underlying character operators were never deleted from the stream, remaining completely searchable, copyable, and extractable.

---

## Step-by-Step Analysis & Verification

### 1. Dump the Underlying Text Stream with `pdftotext`

Using `poppler-utils` (`pdftotext`), we can dump every text stream inside the PDF straight to standard output by passing `-` as the output path:

```bash
$ file Financial_Report_for_ABC_Labs.pdf
Financial_Report_for_ABC_Labs.pdf: PDF document, version 1.7, 1 page(s)

$ pdftotext Financial_Report_for_ABC_Labs.pdf -
Financial Report for ABC Labs, Q1 2022
...
picoCTF{C4n_Y0u_S33_m3_fully}
...
```

Sure enough, `picoCTF{C4n_Y0u_S33_m3_fully}` prints right out in plain text without even opening a GUI viewer!

### 2. Inspecting the Decompressed PDF Operators (`qpdf`)

To verify the layered objects directly inside the file, decompress `/FlateDecode` streams into human-readable QDF syntax with `qpdf`:

```bash
$ qpdf --qdf --object-streams=disable Financial_Report_for_ABC_Labs.pdf unpacked.pdf
$ grep -n -C 4 "C4n_Y0u" unpacked.pdf
```

Looking around the matched line in `unpacked.pdf`, you will see the `BT ... Tj ... ET` text block coexisting right alongside the black-rectangle path commands (`re f`), proving why visual coverage never equals deletion.

### 3. Quick Cross-Platform Fallback (`pypdf`)

If you are on Windows or inside a minimal Python environment without `poppler-utils`, a four-line `pypdf` script extracts the exact same text objects:

```python
from pypdf import PdfReader

reader = PdfReader("Financial_Report_for_ABC_Labs.pdf")
for page_num, page in enumerate(reader.pages, start=1):
    print(f"--- Page {page_num} ---")
    print(page.extract_text())
```

---

## Hardening: How to Actually Redact a PDF

Botched PDF redaction is behind some of the most famous real-world document leaks in legal filings, FOIA releases, and corporate disclosures. To sanitize sensitive documents reliably:

- **Never use black highlighters, shape overlays, or annotations:** Visual overlays leave every character intact in the `BT ... ET` content stream.
- **Use true redaction tools that purge glyphs:** Dedicated tools such as Adobe Acrobat's *Mark for Redaction → Apply* physically delete text objects intersecting the redaction box from the PDF stream; alternatively, containerized sanitizers like **Dangerzone** render every page to raw pixels inside an isolated sandbox and rebuild a brand-new PDF.
- **Scrub metadata and incremental history:** PDFs often retain deleted text in trailing incremental-update sections or XMP metadata (`Author`, `Subject`, revision logs). Strip metadata (`exiftool -all=`), flatten/linearize (`qpdf --linearize`), and always verify the final artifact with `pdftotext final.pdf - | grep -i <secret>` before distribution.

---

## Thanks for reading!

Always test your redacted files with `pdftotext` before hitting send — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
