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
readingTime: 5
---

Drawing a black rectangle over sensitive text in a PDF editor looks convincing on screen—right up until someone presses `Ctrl+A`, copies the selection, or runs `pdftotext`. Visually hiding glyphs is a UI illusion, not a data deletion, and that distinction has caused dozens of high-profile disclosures in court filings, FOIA releases, and vendor reports. **picoCTF 2022 — Redaction Gone Wrong** walks through `Financial_Report_for_ABC_Labs.pdf` down to the raw PDF drawing operators to see why overlays fail and how real document sanitization works.

![Suisei](/assets/images/picoctf/suisei-7.gif)

---

## Why Visual Blackouts Don't Delete PDF Text

A PDF is not a flat grid of pixels like a PNG; it is a **stateful vector object graph** built from numbered indirect objects (`obj ... endobj`), font dictionaries, and zlib-compressed page content streams (`/FlateDecode`). Page rendering follows a PostScript-inspired **painter's algorithm**: graphics operators execute top to bottom, and later shapes simply paint over earlier strokes on the canvas without erasing objects from the underlying stream.

When someone "redacts" a PDF by placing a black rectangle or dark highlight annotation over a line of text, the exporter leaves every original character instruction intact and merely appends a filled path *after* the text block:

```text
Visual Overlay (Unsafe)                  True Redaction (Object Purge)
+-------------------------------+        +-------------------------------+
| BT /F1 11 Tf 72 640 Td        |        | [Intersecting glyphs excised] |
|   (picoCTF{C4n_Y0u_S33_m3_... |        | 0 0 0 rg                      |
| ET                            |        | 70 636 185 14 re f            |
| 0 0 0 rg  70 636 185 14 re f  |        +-------------------------------+
+-------------------------------+        No glyph strings remain in stream
Text still in stream -> extractable!
```

Walking through the unsafe stream instruction by instruction makes the flaw unmistakable:
1. **`BT ... ET` (Begin/End Text):** Selects font `/F1` at 11 pt (`Tf`), positions the text matrix at coordinates `(72, 640)` (`Td`), and emits the literal string `(picoCTF{C4n_Y0u_S33_m3_fully}) Tj`.
2. **`0 0 0 rg` + `re f`:** Sets the non-stroking RGB fill color to black (`0 0 0`) and draws a filled rectangle (`re` defines `(x, y, width, height)`, `f` fills it) over the exact bounding box.

Because the character codes and font `/ToUnicode` mappings stay untouched in the stream, any text parser extracts the hidden string right through the black bar.

---

## Extracting and Verifying the Hidden Strings

### 1. Dump Text Streams with `pdftotext`

Start with `file` to verify the PDF version and page count, then pass `-` as the output path to `pdftotext` (from `poppler-utils`) so extracted text prints straight to stdout:

```bash
$ file Financial_Report_for_ABC_Labs.pdf
Financial_Report_for_ABC_Labs.pdf: PDF document, version 1.7, 1 page(s)

$ pdftotext Financial_Report_for_ABC_Labs.pdf -
Financial Report for ABC Labs, Q1 2022
...
picoCTF{C4n_Y0u_S33_m3_fully}
...
```

### 2. Inspecting the Decompressed Operators (`qpdf`)

To inspect the raw vector instructions directly, decompress `/FlateDecode` streams and expand `/ObjStm` object streams into readable QDF syntax using `qpdf`:

```bash
$ qpdf --qdf --object-streams=disable Financial_Report_for_ABC_Labs.pdf unpacked.pdf
$ grep -n -C 4 "C4n_Y0u" unpacked.pdf
```

Around the matched line in `unpacked.pdf`, you will see the `BT ... Tj ... ET` text block sitting directly above the black-rectangle `re f` path commands—confirming that both layers coexist in the same page stream. You can also run `pdfimages -list Financial_Report_for_ABC_Labs.pdf` to verify whether any raster images are embedded: when a document is truly rasterized and rebuilt, `pdftotext` returns empty output and `pdfimages` lists full-page bitmap XObjects, whereas vector-overlay redactions still expose searchable glyphs cleanly.

### 3. Cross-Platform Extraction & Edge Cases

On Windows or inside minimal containers without `poppler-utils`, `pypdf` extracts the exact same text objects in four lines:

```python
from pypdf import PdfReader

reader = PdfReader("Financial_Report_for_ABC_Labs.pdf")
for page_num, page in enumerate(reader.pages, start=1):
    print(f"--- Page {page_num} ---")
    print(page.extract_text())
```

Real-world document audits come with three subtle edge cases where naive extraction can mislead you:
- **`TJ` kerning arrays and `/ToUnicode` CMaps:** Many PDF writers emit `[(pico) -12 (CTF{...})] TJ` instead of `Tj`, inserting numeric kerning shifts between substrings so raw `grep` on a decompressed stream misses the full word. Worse, fonts that remap glyph indices without a clean `/ToUnicode` CMap table can render legibly on screen while extracting as garbled characters—requiring `pdftotext -raw`, `pdfplumber`, or manual glyph-table inspection.
- **Form XObjects and annotations:** Text inside embedded `/Subtype /Form` XObjects or comment/markup annotations lives outside the main `/Contents` stream, so scripts that only decode page `/Contents` miss sidebar comments, headers, and embedded vector stamps.
- **Incremental updates across `%%EOF` boundaries:** Saving an edited PDF with ordinary "Save" appends new objects and a fresh cross-reference (`xref`) section after `%%EOF` rather than rewriting the file. Checking `qpdf --show-xref` or scanning for multiple `%%EOF` markers often reveals deleted paragraphs sitting intact inside earlier object revisions.

---

## Proper Document Sanitization & Verification Workflows

- **Purge glyphs instead of covering them:** Use genuine redaction engines (such as Adobe Acrobat's *Apply Redactions* or `PyMuPDF`/`fitz`'s `add_redact_annot()` + `apply_redactions()`) that compute bounding-box intersections, split text runs, and physically delete overlapping characters from the stream—never relying on annotation rectangles or CSS-like visual opacity. For untrusted or high-sensitivity files, **Dangerzone** sidesteps PDF parser quirks entirely by rasterizing every page to raw pixels inside a networkless container and rebuilding a clean PDF with zero original vector objects or font tables.
- **Scrub metadata and revision history:** Strip XMP metadata (`Author`, `Title`, edit timestamps) with `exiftool -all= doc.pdf` and rewrite the cross-reference table cleanly via `qpdf --linearize doc.pdf sanitized.pdf` to drop orphaned incremental-update objects.
- **Gate releases with automated verification:** Before publishing any redacted report, run `pdftotext sanitized.pdf - | grep -iE '<sensitive_pattern>'` alongside `strings` on the output file to verify zero residual matches survive anywhere in the byte stream. Also inspect `qpdf --show-xref sanitized.pdf` and `pdfinfo sanitized.pdf` in CI or release checklists so forgotten author fields, hidden form values, or unpurged incremental revisions never slip out in public PDFs.

---

## Thanks for reading!

Always test your redacted files with `pdftotext` before hitting send — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/utumno/sui.gif)
