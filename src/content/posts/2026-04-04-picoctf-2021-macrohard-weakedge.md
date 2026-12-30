---
title: "picoCTF 2021 — MacroHard WeakEdge"
description: "Document forensics walkthrough for picoCTF 2021 MacroHard WeakEdge: unpacking an OOXML .pptm PowerPoint archive and locating hidden Base64 text."
pubDate: "2026-02-23"
slug: "picoctf-2021-macrohard-weakedge"
category: "Forensics"
series: "picoctf"
seriesOrder: 24
difficulty: "Intermediate"
tags: ["picoctf", "forensics", "encoding", "recon", "docker"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2021 — MacroHard WeakEdge

Halloo **SuiiKawaii** dessu!! Office files (`.docx`, `.xlsx`, `.pptm`) are secretly ZIP archives! Let us unpack **picoCTF 2021 — MacroHard WeakEdge** cleanly.

![Suisei](/assets/images/picoctf/suisei-4.gif)

## Task

You download a macro-enabled PowerPoint deck `Forensics is fun.pptm` and need to uncover the hidden flag inside its internal structure.

---

## A little bit of Theory

- Modern Microsoft Office formats (OOXML) bundle XML slides, relationships, and media inside a standard ZIP container.
- Running `unzip` exposes the entire directory tree (`ppt/slides/`, `ppt/slideMasters/`, `ppt/notesSlides/`) so you can audit every XML file safely without ever enabling Office macros!

---

## Solution

### 1. Unzip the `.pptm` package

```bash
mkdir ppt_unpacked && unzip "Forensics is fun.pptm" -d ppt_unpacked
find ppt_unpacked -type f
```

### 2. Locate the hidden file under `ppt/slideMasters/hidden`

```bash
cat ppt_unpacked/ppt/slideMasters/hidden
# Z m x h Z z o g c G l j b 0 N U R n t ... (spaced Base64)
```

### 3. Strip spaces and Base64-decode

```bash
cat ppt_unpacked/ppt/slideMasters/hidden | tr -d " \r\n" | base64 -d
echo ""
```

---

## Troubleshooting & Defense

- Never click "Enable Macros" on untrusted `.pptm`/`.docm` files — always inspect them statically via `unzip` and `olevba`.
- If `base64 -d` warns about padding, ensure trailing newlines and spaces are stripped cleanly.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
