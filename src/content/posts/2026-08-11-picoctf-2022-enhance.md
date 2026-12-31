---
title: "picoCTF 2022 — Enhance!"
description: "Forensics walkthrough for picoCTF 2022 Enhance!: inspecting raw SVG XML source code and extracting hidden flag fragments from <tspan> tags."
pubDate: "2026-01-13"
slug: "picoctf-2022-enhance"
category: "Forensics"
series: "picoctf"
seriesOrder: 9
difficulty: "Beginner"
tags: ["picoctf", "forensics", "bash-cli", "recon", "automation", "xss"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 4
---

# picoCTF 2022 — Enhance!

Halloo **SuiiKawaii** here! 👋✨ Sometimes a forensics challenge looks like a Hollywood "zoom and enhance 10,000x" joke—until you remember how vector graphics are actually stored on disk! In **picoCTF 2022 — Enhance!**, we inspect `drawing.flag.svg` as structured XML rather than fighting microscopic font sizes inside a graphical image viewer.

![Suisei Enhance](/assets/images/picoctf/suisei-7.gif)

---

## Challenge Context & Initial Recon

Downloading the challenge file gives us `drawing.flag.svg`. Opening it in a browser displays colorful concentric target rings with a tiny speck right in the center—rendered too small to read visually. Checking the file signature in the terminal immediately reveals why zooming is unnecessary:

```bash
$ file drawing.flag.svg
drawing.flag.svg: SVG Scalable Vector Graphics image
$ ls -lh drawing.flag.svg
-rw-r--r-- 1 suii suii 2.3K Jan 13 09:05 drawing.flag.svg
```

Unlike raster formats such as PNG or JPEG (which store compressed pixel grids), an **SVG (Scalable Vector Graphics)** file is plain-text **XML** describing geometric paths, stylesheets, and `<text>` / `<tspan>` elements. Even when CSS sets `font-size: 0.003px`, `opacity: 0`, or places text outside the visible `viewBox`, the raw UTF-8 characters remain readable right inside the document source.

---

## Inspecting the Raw SVG XML

Let's search `drawing.flag.svg` for text nodes and XML comments before deciding how to parse it:

```bash
$ grep -nE "<tspan|<!--" drawing.flag.svg
37:      <tspan id="tspan3748">p </tspan>
39:      <tspan id="tspan3752">i </tspan>
41:      <tspan id="tspan3756">c </tspan>
43:      <tspan id="tspan3760">o </tspan>
45:      <tspan id="tspan3764">C </tspan>
47:      <tspan id="tspan3768">T </tspan>
49:      <tspan id="tspan3772">F </tspan>
51:      <tspan id="tspan3776">{ </tspan>
```

Aha! Inkscape split the flag across sequential `<tspan>` elements, padding individual characters or short chunks with trailing spaces (`p `, `i `, `c `, `o `). Trying to read that with a quick `grep` regex easily breaks if attributes span multiple lines or nested `<tspan>` tags appear—so using a real XML parser is much cleaner.

---

## Clean Extraction Methods

### 1. Portable XML Parsing in Python

Python's standard `xml.etree.ElementTree` preserves document order and avoids fragile regex matching. Because SVG tags live under the `http://www.w3.org/2000/svg` XML namespace, ElementTree stores tag names as `{http://www.w3.org/2000/svg}tspan`. Matching the namespace explicitly (or checking `.endswith("}tspan")`) extracts every text run cleanly:

```python
import xml.etree.ElementTree as ET

SVG_NS = "{http://www.w3.org/2000/svg}"
tree = ET.parse("drawing.flag.svg")

fragments = [
    "".join(el.itertext()).strip()
    for el in tree.getroot().iter(f"{SVG_NS}tspan")
]
flag = "".join(fragments).replace(" ", "")
print(flag)
```

Running it strips the padding whitespace and stitches every fragment in document order:

```bash
$ python3 extract_svg.py
picoCTF{3nh4nc3d_24374675}
```

*(Note: when parsing untrusted XML/SVG files inside production services rather than a known CTF artifact, prefer `defusedxml.ElementTree` over the standard library `xml.etree.ElementTree` to block XML External Entity (XXE) and billion-laughs entity-expansion attacks.)*

### 2. Pure CLI Alternative (`xmllint`)

If you are on a minimal Linux container without Python scripts handy, `xmllint` (from `libxml2-utils`) evaluates XPath directly using `local-name()` to bypass XML namespaces in one line:

```bash
$ xmllint --xpath '//*[local-name()="tspan"]/text()' drawing.flag.svg | tr -d ' \n'
picoCTF{3nh4nc3d_24374675}
```

---

## AppSec Takeaway: Why Untrusted SVGs Equal Stored XSS

From a defensive engineering perspective, the exact property that made **Enhance!** easy to solve—SVG being active XML rather than inert pixel data—makes user-uploaded `.svg` files risky in web applications.

Unlike PNG or JPEG, an SVG document can legally embed `<script>` blocks, `onload=` event handlers, `<foreignObject>` HTML payloads, and external resource fetches. If an app lets users upload `.svg` avatars and renders them inline or serves them from the main application origin with `Content-Type: image/svg+xml`, an attacker achieves **Stored XSS** the moment another user opens the image URL directly.

To handle user-supplied SVGs safely in production:
- **Prefer rasterization or strict rejection** for profile avatars/thumbnails so active markup never reaches the browser.
- **Sanitize with an SVG-aware allowlist** (such as DOMPurify configured for SVG) if vector graphics are strictly required, stripping `<script>`, `<foreignObject>`, and `on*` attributes.
- **Isolate the serving origin:** Host uploads on a separate cookieless domain with `Content-Security-Policy: default-src 'none'; sandbox;` and `Content-Disposition: attachment` so embedded scripts cannot touch authenticated sessions.

Thanks for reading! — **Otsumachi!!** 💙☄️✨

![Wah](/assets/wah.gif)
