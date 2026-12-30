---
title: "picoCTF 2022 — Enhance!"
description: "Forensics walkthrough for picoCTF 2022 Enhance!: inspecting raw SVG XML source code and extracting hidden flag fragments from <tspan> tags."
pubDate: "2025-11-26"
slug: "picoctf-2022-enhance"
category: "Forensics"
series: "picoctf"
seriesOrder: 12
difficulty: "Beginner"
tags: ["picoctf", "forensics", "bash-cli", "recon", "automation", "xss"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — Enhance!

Halloo **SuiiKawaii** dessu!! Here's a classic "zoom in 10,000% like CSI — or just open it in a text editor!" forensics challenge: **picoCTF 2022 — Enhance!**

![Suisei Enhance](/assets/images/markdown/suii.gif)

## Task

> *"Download this image file and find the flag."*

You download **`drawing.flag.svg`**. Viewing it in a browser shows a colorful geometric target — with a microscopic speck right in the center that's way too tiny to read visually.

---

## A little bit of Theory

Unlike raster formats (PNG, JPEG), **SVG (Scalable Vector Graphics)** files are **plain-text XML documents** describing shapes, paths, and text elements (`<text>` and `<tspan>`).

That means even if text is rendered at `font-size: 0.003px` or painted the same color as the background, the raw characters are sitting right there in plain UTF-8 text inside the `.svg` file!

---

## Solution

### 1. Inspect the SVG as plain text

```bash
file drawing.flag.svg
# drawing.flag.svg: SVG Scalable Vector Graphics image

grep -n "<tspan" drawing.flag.svg
```

Output shows tiny `<tspan>` elements holding pieces of the flag with extra spaces between characters:

```xml
<tspan ...>p </tspan>
<tspan ...>i </tspan>
<tspan ...>c </tspan>
<tspan ...>o </tspan>
...
```

### 2. Extract and stitch cleanly with Python or CLI

Using a one-line Python XML parser guarantees clean extraction with zero tag noise:

```bash
python3 -c '
import xml.etree.ElementTree as ET
root = ET.parse("drawing.flag.svg").getroot()
parts = [el.text.strip() for el in root.iter() if el.tag.endswith("tspan") and el.text]
print("".join(parts).replace(" ", ""))
'
# picoCTF{3nh4nc3d_...}
```

Or using pure shell tools (`grep` + `sed` + `tr`):

```bash
grep -oP '(?<=>)[^<]+(?=</tspan>)' drawing.flag.svg | tr -d ' \n'
echo ""
```

---

## Troubleshooting & Defense

- **`grep -P` not supported on macOS?** Use the Python `xml.etree.ElementTree` snippet above — it works identically on Linux, macOS, and Windows!
- **Real-world AppSec Reminder:** Because SVGs are XML documents (and can even embed `<script>` tags!), web apps that allow users to upload `.svg` files as avatars must sanitize them strictly or serve them with `Content-Security-Policy: sandbox` / `Content-Disposition: attachment` to prevent Stored XSS.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
