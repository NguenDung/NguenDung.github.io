---
title: "picoCTF 2022 — Redaction Gone Wrong"
description: "Document forensics walkthrough for picoCTF 2022 Redaction Gone Wrong: extracting improperly redacted text underneath PDF black boxes using pdftotext."
pubDate: "2026-03-23"
slug: "picoctf-2022-redaction-gone-wrong"
category: "Forensics"
series: "picoctf"
seriesOrder: 28
difficulty: "Beginner"
tags: ["picoctf", "forensics", "bash-cli", "recon"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — Redaction Gone Wrong

Halloo **SuiiKawaii** dessu!! Drawing a black rectangle on top of text in a PDF does NOT erase the underlying text!! Let us prove it in **picoCTF 2022 — Redaction Gone Wrong**.

![Suisei](/assets/images/picoctf/suisei-8.gif)

## Task

You download `Financial_Report_for_ABC_Labs.pdf` where sensitive lines appear covered by black redaction bars.

---

## A little bit of Theory

- PDF files store text streams and vector shapes as separate layers.
- Highlighting text in black or placing an opaque rectangle over it only hides it visually — the original UTF-8 text remains completely selectable and readable with `pdftotext`.

---

## Solution

### Extract all text layers with `pdftotext`

```bash
pdftotext Financial_Report_for_ABC_Labs.pdf -
# Prints the full report including the hidden picoCTF{C4n_Y0u_S33_m3_fully} flag!
```

---

## Troubleshooting & Defense

- Don't have `pdftotext` (`poppler-utils`)? Even pressing `Ctrl+A` → `Ctrl+C` in a PDF viewer and pasting into Notepad reveals un-flattened text!
- Real-world defense: use proper **sanitized PDF redaction** tools that permanently purge characters from the text stream and rasterize affected regions.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
