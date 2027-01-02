---
title: "PortSwigger — Blind XXE & SVG Uploads: Hardening Image & Document Parsers"
description: "Sanitizing uploaded SVGs and disabling external entity resolution in ImageMagick/libxml — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-01-29"
slug: "portswigger-xxe-xinclude-and-svg-upload-hardening"
category: "Web"
series: "portswigger"
seriesOrder: 27
difficulty: "Intermediate"
tags: ["portswigger", "web", "xxe", "file-upload"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Most teams remember to lock down SOAP endpoints, yet forget that `.svg` avatars, `.docx` exports, and PDF converters are XML documents in disguise. In this walkthrough, we look at how blind XXE and `XInclude` surface inside image and document pipelines, and how to harden `libxml`, Python XML parsers, and ImageMagick so uploads cannot read local files or trigger SSRF.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## The Hidden XML Surface in Image and Office Pipelines

An SVG file is not a raster grid—it is an XML document parsed by browsers, `librsvg`, `libxml2`, Batik, or ImageMagick delegates. The same applies to `.docx`, `.xlsx`, `.pptx`, and `.odt` files, which are ZIP containers packed with XML manifests (`word/document.xml`, `[Content_Types].xml`).

When a web app accepts an "image" or "spreadsheet" upload and forwards it straight to a thumbnailer or metadata extractor, the parser often runs with default settings. Historically, default parser configurations permitted `<!DOCTYPE>` declarations, external `SYSTEM` entities (`file://`, `http://`), and parameter entities (`%dtd;`) inside DTD subsets. Even when the parser output never appears in the HTTP response—classic **blind XXE**—an external parameter entity or `XInclude` element can still initiate outbound DNS/HTTP callbacks or trigger parser-level error leaks.

---

## How Blind XXE and XInclude Slip Past Naive Checks

Two common failure modes show up in real audits:

1. **Extension-only or MIME-only upload checks:** Checking `image/svg+xml` or magic bytes (`<svg`) proves the file looks like vector graphics, not that it lacks a `<!DOCTYPE>` prologue or `xi:include` directive.
2. **Embedded XML inside trusted wrappers:** When an application embeds user-controlled strings inside a larger server-side XML template (preventing the user from writing a top-level `<!DOCTYPE>`), `XInclude` (`xmlns:xi="http://www.w3.org/2001/XInclude"`) can still instruct an XInclude-aware parser to fetch an arbitrary local file or internal URL mid-document.

```xml
<!-- Illustrative SVG test fixture containing DTD/entity and XInclude vectors -->
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE svg [
  <!ENTITY ext SYSTEM "http://127.0.0.1:8080/healthz">
]>
<svg xmlns="http://www.w3.org/2000/svg"
     xmlns:xi="http://www.w3.org/2001/XInclude"
     width="120" height="120">
  <text x="10" y="20">&ext;</text>
  <xi:include parse="text" href="file:///etc/hostname"/>
</svg>
```

If a thumbnail service or XML parser processes this fixture with entity expansion or `XInclude` enabled, the parser attempts network or filesystem reads before any pixel rasterization even begins.

---

## Disabling DTDs and External Entities Across Parsers

The durable fix is to reject DTDs, external entities, and network fetches at the parser layer, **never** by regex-stripping `<!ENTITY` (which breaks on UTF-16 encodings, comments, or nested CDATA). In Python, use `defusedxml` for untrusted XML or configure `lxml.etree.XMLParser` explicitly with `resolve_entities=False`, `no_network=True`, and `load_dtd=False`, then strip unsafe SVG elements before storing or rasterizing:

```python
import defusedxml.ElementTree as DefusedET
from defusedxml.common import DefusedXmlException
from lxml import etree

ALLOWED_SVG_TAGS = {
    "{http://www.w3.org/2000/svg}svg",
    "{http://www.w3.org/2000/svg}g",
    "{http://www.w3.org/2000/svg}path",
    "{http://www.w3.org/2000/svg}circle",
    "{http://www.w3.org/2000/svg}rect",
    "{http://www.w3.org/2000/svg}line",
    "{http://www.w3.org/2000/svg}polygon",
}

def sanitize_svg(raw_bytes: bytes) -> bytes:
    # Step 1: Reject DTDs, external entities, and entity expansion bombs
    try:
        DefusedET.fromstring(raw_bytes, forbid_dtd=True, forbid_entities=True, forbid_external=True)
    except DefusedXmlException as exc:
        raise ValueError(f"Unsafe XML prologue rejected: {exc}") from exc

    # Step 2: Parse with network/DTD disabled and enforce strict tag + attribute allowlist
    parser = etree.XMLParser(resolve_entities=False, no_network=True, load_dtd=False, dtd_validation=False)
    root = etree.fromstring(raw_bytes, parser=parser)
    for elem in list(root.iter()):
        if elem.tag not in ALLOWED_SVG_TAGS:
            parent = elem.getparent()
            if parent is not None:
                parent.remove(elem)
            continue
        for attr in list(elem.attrib):
            if attr.lower().startswith("on") or "href" in attr.lower():
                del elem.attrib[attr]
    return etree.tostring(root, xml_declaration=True, encoding="utf-8")
```

For systems invoking ImageMagick on user uploads, enforce a strict `policy.xml` that blocks remote coders, `MVG`, `MSL`, and raw `SVG` delegates unless strictly required in an isolated sandbox:

```xml
<!-- /etc/ImageMagick-7/policy.xml excerpt -->
<policymap>
  <policy domain="coder" rights="none" pattern="EPHEMERAL" />
  <policy domain="coder" rights="none" pattern="URL" />
  <policy domain="coder" rights="none" pattern="HTTP" />
  <policy domain="coder" rights="none" pattern="HTTPS" />
  <policy domain="coder" rights="none" pattern="MVG" />
  <policy domain="coder" rights="none" pattern="MSL" />
  <policy domain="coder" rights="none" pattern="SVG" />
  <policy domain="path" rights="none" pattern="@*" />
</policymap>
```

---

## Sanitizing Uploaded SVGs and Verifying Parser Behavior

Verify your hardened parser against both a DTD/entity fixture and an `XInclude` fixture in an automated test suite, and confirm `xmllint --nonet` refuses external fetches:

```bash
$ python3 -c '
from svg_guard import sanitize_svg
fixture = open("tests/fixtures/xxe-svg.xml", "rb").read()
try:
    sanitize_svg(fixture)
except ValueError as err:
    print("BLOCKED:", err)
'
BLOCKED: Unsafe XML prologue rejected: DTDForbidden(name='svg', system_id=None, public_id=None)

$ identify -list policy | grep -E 'HTTP|MVG|SVG'
  Pattern: HTTP   Rights: None
  Pattern: MVG    Rights: None
  Pattern: SVG    Rights: None
```

When serving sanitized SVGs back to users, deliver them from a separate origin domain with `Content-Security-Policy: sandbox; default-src 'none'` and `X-Content-Type-Options: nosniff` so inline scripts or style leaks never execute in your main application origin.

---

## Parser & Upload Pipeline Checklist

- Disable `DOCTYPE`, external entity resolution, and `XInclude` processing globally in every XML, Office, and SVG parser (`defusedxml`, `disallow-doctype-decl`, `LIBXML_NOENT` off).
- Transcode user-supplied SVGs to PNG/WebP inside an unprivileged, network-isolated container or reject SVG uploads outright when raster images suffice.
- Lock down `/etc/ImageMagick-*/policy.xml` to deny `URL`, `HTTP`, `HTTPS`, `MVG`, `MSL`, and `@*` indirect file reads.
- Serve any retained user-uploaded vector files from an isolated CDN/bucket domain with `Content-Disposition: attachment` or a strict `sandbox` CSP.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)
