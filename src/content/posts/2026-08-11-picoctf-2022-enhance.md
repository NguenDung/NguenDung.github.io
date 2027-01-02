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

Opening `drawing.flag.svg` in a browser renders colorful concentric target rings with a tiny speck dead center—a classic "zoom and enhance" setup where zooming to maximum browser magnification still refuses to turn that dot into readable text. The trick in **picoCTF 2022 — Enhance!** is remembering that vector graphics are not pixel grids at all: on disk, an `.svg` file is plain UTF-8 XML, and the flag is sitting verbatim inside the document tree.

![Suisei Enhance](/assets/images/picoctf/suisei-6.gif)

---

## Raster Pixels vs. Vector XML Trees

Before opening any GUI editor, run `file` and `ls -lh` on the artifact:

```bash
$ file drawing.flag.svg
drawing.flag.svg: SVG Scalable Vector Graphics image
$ ls -lh drawing.flag.svg
-rw-r--r-- 1 suii suii 2.3K Jan 13 09:05 drawing.flag.svg
```

Unlike raster formats (PNG, JPEG, WebP) that store compressed pixel buffers, **SVG (Scalable Vector Graphics)** describes shapes, layers, and typography as declarative **XML nodes**. Vector authoring tools like Inkscape also add custom editor namespaces (`inkscape:`, `sodipodi:`) alongside inline CSS rules and geometric transforms (`transform="matrix(...)"`). Even if CSS sets `font-size: 0.003px`, `opacity: 0`, `display: none`, or positions a `<text>` block outside the visible `viewBox`, the underlying UTF-8 characters remain verbatim inside the XML source. Rendering engines discard sub-pixel glyphs during rasterization, while any text editor or XML parser reads every byte directly from disk.

---

## Inspecting the Inkscape Document Structure

Searching `drawing.flag.svg` with `grep` immediately reveals how Inkscape serialized the flag inside `<text>` and `<tspan>` child nodes:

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

Structurally, the SVG DOM looks like this:

```text
<svg xmlns="http://www.w3.org/2000/svg" ...>
  └── <g id="layer1">
        ├── <circle ... />                  (concentric target rings)
        └── <text style="font-size:...">
              ├── <tspan id="tspan3748">p </tspan>
              ├── <tspan id="tspan3752">i </tspan>
              └── ... (character fragments with trailing space)
```

Notice why parsing this with a naive `grep` or regex breaks easily: XML attributes can wrap across multiple lines, `<tspan>` nodes can nest inside other `<tspan>` nodes, and characters like `<` or `&` would be entity-escaped (`&lt;`, `&amp;`). Equally important in real forensics work, watch out for **compressed `.svgz` files** (which are just gzip-compressed XML): running `grep` or `ElementTree.parse()` straight on an `.svgz` throws a binary/malformed token error until you decompress it first with `gzip -dc`. Using a proper XML parser handles multi-line attributes, nested text runs, and entity unescaping automatically.

---

## Namespace-Aware Extraction (Python & `xmllint`)

### 1. Python `ElementTree`

Every standard SVG tag lives inside the `http://www.w3.org/2000/svg` XML namespace, so Python's `xml.etree.ElementTree` stores elements in Clark notation as `{http://www.w3.org/2000/svg}tspan`. Searching by tag name without that `{namespace}` prefix returns zero matches—a common gotcha when scripting XML extraction. Using `.itertext()` also collects text across any nested child nodes in document order, and avoids tripping over SVG `viewBox` coordinate clipping or CSS `transform="matrix(...)"` offsets that push elements outside the rendered viewport:

```python
import xml.etree.ElementTree as ET

SVG_NS = "{http://www.w3.org/2000/svg}"
tree = ET.parse("drawing.flag.svg")

fragments = [
    "".join(el.itertext()).strip()
    for el in tree.getroot().iter(f"{SVG_NS}tspan")
]
flag = "".join(fragments)
print(flag)
```

```bash
$ python3 extract_svg.py
picoCTF{3nh4nc3d_24374675}
```

*(Edge case: here each `<tspan>` carries a single trailing space like `"p "` so `.strip()` cleanly removes it without collapsing intentional spaces inside multi-word strings. If a file embeds `xml:space="preserve"` or nested spans, inspecting `fragments` before joining prevents accidentally duplicating nested text—and on untrusted SVGs in production, swap `xml.etree.ElementTree` for `defusedxml.ElementTree` so DTD entity expansion cannot stall your parser.)*

### 2. One-Line CLI Alternative (`xmllint`)

If you are working inside a minimal Linux container without writing a script, `xmllint` (from `libxml2-utils`) bypasses namespace prefixes cleanly with XPath's `local-name()` function:

```bash
$ xmllint --xpath '//*[local-name()="tspan"]/text()' drawing.flag.svg | tr -d ' \n'
picoCTF{3nh4nc3d_24374675}
```

---

## Why SVG Uploads Are a Security Boundary (XSS & XXE)

From an AppSec standpoint, the exact property that makes **Enhance!** easy to solve—SVG being active XML rather than inert pixels—turns user-uploaded `.svg` files into a high-impact attack surface:

- **Stored XSS in the Browser:** Unlike PNG or JPEG, an SVG document legally supports `<script>` tags, `onload=` handlers, `<animate onbegin=...>`, and `<foreignObject>` HTML blocks. Modern browsers block JavaScript inside `<img src="avatar.svg">` tags, which lulls developers into a false sense of security—**but** opening that exact same `.svg` URL directly in a top-level tab, an `<iframe>`, or a download preview served with `Content-Type: image/svg+xml` executes the embedded script with full access to the application's origin and cookies.
- **XXE & SSRF on the Server:** Because SVG is XML, parsing untrusted uploads server-side (for thumbnailing via ImageMagick delegates, `librsvg`, or standard `xml.etree.ElementTree`) can expose **XML External Entity (XXE)** local file reads, Billion Laughs entity-expansion DoS, or SSRF against internal cloud metadata endpoints unless external DTDs and network fetches are explicitly disabled (for instance, using `defusedxml` in Python).

To handle user-supplied SVGs safely in production:
1. **Prefer rasterization or strict rejection** for avatars and thumbnails so active XML markup never reaches end users.
2. **Sanitize with an SVG-aware allowlist** (such as DOMPurify configured with `USE_PROFILES: { svg: true }`) if vector graphics are genuinely required, stripping `<script>`, `<foreignObject>`, external `href`/`xlink:href` URLs, and all `on*` event attributes.
3. **Audit static assets & isolate the serving origin:** In CI pipelines or asset storage buckets, scan `.svg` files for active primitives before publishing (for example, `grep -rnE '<script|<foreignObject|javascript:|on[a-z]+\s*=' ./public/assets/` catches common inline payloads during a quick triage audit). Serve user uploads from a separate cookieless origin with `Content-Security-Policy: default-src 'none'; sandbox;`, `X-Content-Type-Options: nosniff`, and `Content-Disposition: attachment` so embedded scripts cannot touch authenticated sessions even if a sanitizer is bypassed.

Thanks for reading! — **Otsumachi!!** 💙☄️✨

![Wah](/assets/images/crypto/sui.gif)
