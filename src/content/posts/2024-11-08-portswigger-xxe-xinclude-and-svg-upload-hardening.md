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
readingTime: 6
---

Most engineering teams lock down SOAP and REST XML APIs on day one, then overlook the quiet parser sitting behind `/api/profile/avatar` or an invoice-import worker. An `.svg` avatar is not a grid of pixels—it is an XML document—and `.docx`, `.xlsx`, `.pptx`, and `.odt` files are ZIP archives stuffed with XML manifests (`word/document.xml`, `[Content_Types].xml`, `xl/sharedStrings.xml`). If the backend hands those bytes straight to a default `libxml2`, Java `DocumentBuilder`, or ImageMagick delegate pipeline, an attacker does not need an application logic bug to probe internal cloud metadata or read `/etc/hostname`: the parser itself happily follows `<!DOCTYPE>` entities and `xi:include` tags before a single pixel renders.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Where XML Parsers Hide in Upload & Export Pipelines

Whenever a service accepts structured documents or vector graphics, XML parsing tends to show up in places security reviews miss:
- **Avatar and icon rasterizers:** `librsvg`, Apache Batik, Inkscape CLI, and ImageMagick (`convert`/`magick`) parsing uploaded `.svg` files to produce `.png` thumbnails. In ImageMagick, an `.svg` upload may be routed either to its built-in `MSVG` coder or an external `rsvg` / `inkscape` delegate depending on compile-time build flags.
- **Spreadsheet and document importers:** Python `openpyxl`, `python-docx`, or Java Apache POI reading ZIP-packaged Open Packaging Conventions (OPC) XML streams inside `.xlsx`/`.docx` uploads (`word/document.xml`, `xl/workbook.xml`, `[Content_Types].xml`, `_rels/.rels`). Because security checks often scan only the outer container, an attacker can inject an external entity inside one of the inner XML entries and wait for the importer to unpack and parse it.
- **PDF generators and SAML/RSS consumers:** HTML-to-PDF bridges, e-invoice formats (UBL), and identity assertion handlers evaluating nested XML metadata.

```text
User uploads avatar.svg (or report.xlsx)
        │
        ▼  Naive check: Content-Type == "image/svg+xml" & starts with "<svg" (BYPASSED)
  ┌─────────────────────────────────────────────────────────────────────┐
  │ XML Parser / Delegate (libxml2, Batik, ImageMagick)                 │
  │   ├─ <!DOCTYPE> + %dtd; SYSTEM "http://..."  ──▶ Outbound SSRF/DNS  │
  │   ├─ <xi:include href="file:///etc/passwd"/> ──▶ Local File Read    │
  │   └─ Nested entity expansion (&lol9;)        ──▶ CPU / Memory DoS   │
  └─────────────────────────────────────────────────────────────────────┘
        │
        ▼  Hardened path: defusedxml -> XMLParser(no_network=True, resolve_entities=False)
           -> Tag/Attribute Allowlist -> Sandboxed Rasterizer -> Isolated CDN Origin
```

Notice why magic-byte and `Content-Type` checks offer zero protection here: a malicious `.svg` *is* a valid `image/svg+xml` document, and a tampered `.xlsx` *is* a valid PKZIP archive. Even if you strip `<script>` tags with a naive HTML sanitizer before rasterization, the XML parser processes `<!DOCTYPE>` and entity declarations during the initial parse pass—long before any DOM sanitizer or pixel renderer sees the tree.

---

## Blind XXE, Parameter Entities, and `XInclude` Mechanics

When the HTTP response returns only `"Avatar updated"` or a rasterized PNG, classic in-band XXE (`&xxe;` echoed in a text field) fails—so attackers pivot to **blind XXE** through three mechanisms:

1. **Out-of-band external parameter entities (`%dtd;`):** Standard general entities (`&ext;`) cannot be referenced inside another entity declaration in a DTD, which prevents concatenating local file contents into a URL directly in the main document. Parameter entities (`%`) lift that restriction inside an external DTD fetched from an attacker-controlled server: the remote DTD defines a file entity, interpolates it into a second HTTP URL entity, and forces the victim parser to exfiltrate the file via query string or DNS subdomain.
2. **Error-based local file exfiltration:** Even when outbound egress is blocked at the firewall, an external DTD—or an existing local system `.dtd` file found on the host OS (such as `/usr/share/yelp/dtd/docbookx.dtd` or DocBook/Fontconfig DTDs)—can be repurposed to reference a nonexistent local path containing an interpolated `%file;` entity (`file:///nonexistent/%file;`). If the application surfaces parser exceptions, the first line of the target file leaks straight into the HTTP `500` trace.
3. **`XInclude` inside wrapped XML fragments:** Sometimes an application injects user-supplied XML into a fixed server-side wrapper (such as a SOAP envelope or report template), preventing the user from declaring a top-level `<!DOCTYPE>`. If the underlying parser enables `XInclude` (`xmlns:xi="http://www.w3.org/2001/XInclude"`), an attacker can embed `<xi:include parse="text" href="file:///etc/hostname"/>` anywhere inside the body and trigger arbitrary reads without a DTD. Note also that SVG brings non-XXE parser risks of its own: `<image xlink:href="http://169.254.169.254/...">`, CSS `@import url(...)`, and `<foreignObject>` can all trigger SSRF or stored XSS if rendered directly in a browser on the main origin.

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

---

## Parser Quirks & Why Regex Filters Fail

Attempting to regex-strip `<!ENTITY` or `<!DOCTYPE` before parsing is brittle and routinely bypassed with UTF-16LE/BE byte-order marks (`0xFF 0xFE`), XML comments splitting tokens, or `XInclude` payloads that contain neither keyword.

Worse, native parser flags contain notorious naming traps. In C's **`libxml2`**, the parser option `XML_PARSE_NOENT` actually means **"substitute entities"**—turning it *on* enables entity expansion rather than disabling it! Similarly, Java's `DocumentBuilderFactory` requires `http://apache.org/xml/features/disallow-doctype-decl` set to `true` (and `setXIncludeAware(false)` plus `setExpandEntityReferences(false)`), because disabling only one feature leaves parameter entities or `XInclude` active.

Even with network access turned off, leaving DTDs enabled exposes the worker to Billion Laughs recursive entity expansion DoS (`&a;` expanding exponentially into gigabytes of RAM).

---

## Defense in Depth: `defusedxml`, Tag Allowlists, and `policy.xml`

The durable fix rejects DTDs, entities, and external references at the parser layer first, then sanitizes SVG elements against a strict structural allowlist (removing `<script>`, `<foreignObject>`, event handlers like `onload=`, and `href`/`xlink:href` external references):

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
        DefusedET.fromstring(
            raw_bytes, forbid_dtd=True, forbid_entities=True, forbid_external=True
        )
    except DefusedXmlException as exc:
        raise ValueError(f"Unsafe XML prologue rejected: {exc}") from exc

    # Step 2: Parse with network/DTD disabled and enforce strict tag + attribute allowlist
    parser = etree.XMLParser(
        resolve_entities=False, no_network=True, load_dtd=False, dtd_validation=False
    )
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

Note one important edge case: `defusedxml` blocks DTDs and entities, while `lxml`'s `etree.XMLParser` does not resolve `xi:include` unless `root.xinclude()` is explicitly called—still, stripping any `{http://www.w3.org/2001/XInclude}include` element via `ALLOWED_SVG_TAGS` guarantees nothing downstream (such as a rasterizer) ever sees it.

If ImageMagick sits anywhere in your media pipeline, lock down `/etc/ImageMagick-7/policy.xml` to strip dangerous coders and indirect `@` file reads (`pattern="@*"`), which otherwise let an image conversion read local files into text captions:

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

## Verification, Codebase Auditing & Production Controls

Run automated verification against both DTD/entity fixtures and ImageMagick policies, and audit your codebase for unsafe parser flags:

```bash
# 1. Verify sanitizer blocks DTD/entity fixture
$ python3 -c '
from svg_guard import sanitize_svg
fixture = open("tests/fixtures/xxe-svg.xml", "rb").read()
try:
    sanitize_svg(fixture)
except ValueError as err:
    print("BLOCKED:", err)
'
BLOCKED: Unsafe XML prologue rejected: DTDForbidden(name='svg', system_id=None, public_id=None)

# 2. Confirm ImageMagick policy disables network & vector coders
$ identify -list policy | grep -E 'HTTP|MVG|SVG'
  Pattern: HTTP   Rights: None
  Pattern: MVG    Rights: None
  Pattern: SVG    Rights: None

# 3. Hunt for dangerous libxml2 / Java parser patterns across repos
$ rg -n "XML_PARSE_NOENT|resolve_entities=True|setXIncludeAware\(true\)" src/
```

For production hardening and detection:
- **Rasterize or isolate origins:** Prefer converting user SVGs to PNG/WebP inside a network-isolated container (`--network=none` / Kubernetes `NetworkPolicy` denying egress and `169.254.169.254`). If you must serve raw SVGs, host them on a separate static domain with `Content-Security-Policy: sandbox; default-src 'none'`, `X-Content-Type-Options: nosniff`, and `Content-Disposition: attachment` for downloads.
- **Inspect Office ZIP archives before parsing:** Validate uncompressed XML size ratios (defending against zip bombs) and pass each extracted XML part through a DTD-forbidding parser.
- **Alert on parser blocks:** Log `DefusedXmlException` rejections and ImageMagick `attempt to perform an operation not allowed by the security policy` errors to your SIEM—spikes reliably flag automated XXE scanners probing upload endpoints.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)
