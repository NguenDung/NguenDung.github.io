---
title: "picoCTF 2022 — Inspect HTML & Includes"
description: "Client-side web recon walkthrough for Inspect HTML and Includes: enumerating HTML comments, linked CSS files, and external JavaScript assets."
pubDate: "2026-10-12"
slug: "picoctf-2022-inspect-html-and-includes"
category: "Web"
series: "picoctf"
seriesOrder: 27
difficulty: "Beginner"
tags: ["picoctf", "web", "http", "recon"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 5
---

# picoCTF 2022 — Inspect HTML & Includes

Right-clicking "Inspect Element" in a browser shows you the browser's **reconstructed DOM tree**—after the parser auto-closed malformed tags, stripped HTTP headers from view, and started running scripts that can mutate nodes on the fly. That is why the first rule of web recon is reading the raw bytes off the wire before trusting what the viewport renders. Two beginner **picoCTF 2022** challenges—**Inspect HTML** and **Includes**—drill that habit cleanly across HTML documents, CSS stylesheets, and external JavaScript.

![Wink](/assets/images/advice/suihi.gif)

---

## Rendered DOM vs. Raw HTTP Asset Graph

When you load a single URL, your browser rarely makes a single request. It parses the initial HTML byte stream, builds a document tree, and immediately dispatches parallel `GET` requests for every referenced stylesheet (`<link rel="stylesheet">`), script (`<script src>`), and media asset:

```text
  Client (curl / Browser)
     |
     +---> GET /             ---> 200 OK (text/html)  [<!-- HTML comments -->]
             |
             |-- <link href="style.css"> ---> GET /style.css  [/* CSS comments */]
             |-- <script src="script.js"> --> GET /script.js  [// JS comments]
```

**Inspect HTML** hides its flag inside an HTML comment (`<!-- ... -->`) in the root response. **Includes** leaves `/` clean and splits the flag across two external files: part 1 inside a CSS comment in `style.css`, and part 2 inside a JavaScript comment in `script.js`. Understanding that split—one origin, multiple independent HTTP responses, three different comment syntaxes—matters far beyond CTFs whenever you audit single-page apps or static sites.

---

## Reading Raw Headers and Markup with `curl`

Start at the HTTP layer with `curl -i -s` (adding `-L` if a target redirects and `--compressed` if a server returns `gzip`-encoded bodies) so you see both response headers and unparsed markup:

```bash
$ curl -i -s http://saturn.picoctf.net:55555/
HTTP/1.1 200 OK
Content-Type: text/html; charset=utf-8
Content-Length: 482

<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Inspect Me</title>
</head>
<body>
  <h1>Welcome</h1>
  <!-- picoCTF{1n5p3t0r_0f_h7ml_...} -->
</body>
</html>
```

Why bother with `curl -i` instead of only hitting `Ctrl+U` (View Page Source)? First, headers expose server stacks (`Server`, `X-Powered-By`), caching rules (`Cache-Control`, `ETag`), and security policies (`Content-Security-Policy`, `X-Frame-Options`). Second, `curl` does not follow JavaScript redirects or execute DOM-wiping scripts, so comments or template fragments that client-side frameworks overwrite on mount remain visible in the initial HTTP payload.

---

## Fetching External CSS & JavaScript in Includes

In **Includes**, `/` returns clean HTML containing two relative sub-resource tags:

```html
<link rel="stylesheet" href="style.css">
<script src="script.js"></script>
```

Because browsers resolve relative URLs against the document origin (or `<base href="...">` if present), we can pull each file directly from the terminal:

```bash
$ curl -s http://saturn.picoctf.net:55556/style.css | tail -n 5
body {
  background-color: #111;
}
/*  picoCTF{1nclu51v17y_1of2_  */

$ curl -s http://saturn.picoctf.net:55556/script.js | tail -n 5
function greet() {
  console.log("loaded");
}
//  f7w_2of2_...}
```

Concatenating both fragments reassembles the flag. Notice a subtle trap for scripted recon: comment tokens differ across MIME types (`<!-- ... -->` in HTML, `/* ... */` in CSS, and `//` or `/* ... */` in JS), while inline URLs inside strings (`"https://..."`) contain `//` too—so naive `grep "//"` over minified JS bundles generates endless false positives unless you anchor or filter carefully.

---

## Automating Sub-Resource Enumeration in Python

On real engagements, an application loads dozens of hashed JS chunks and CSS bundles rather than two neat files. Using only Python's standard library (`html.parser` and `urllib`), you can crawl a page's linked assets, filter by text `Content-Type`, and inspect comments across every response:

```python
import re
from html.parser import HTMLParser
from urllib.parse import urljoin
from urllib.request import urlopen

class AssetParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.assets = []

    def handle_starttag(self, tag, attrs):
        attr_map = dict(attrs)
        if tag == "link" and "href" in attr_map:
            self.assets.append(attr_map["href"])
        elif tag == "script" and "src" in attr_map:
            self.assets.append(attr_map["src"])

base_url = "http://127.0.0.1:8080/"
html = urlopen(base_url, timeout=5).read().decode("utf-8", errors="replace")
parser = AssetParser()
parser.feed(html)

for path in [""] + parser.assets:
    full_url = urljoin(base_url, path)
    with urlopen(full_url, timeout=5) as resp:
        ctype = resp.headers.get("Content-Type", "")
        if not any(t in ctype for t in ("text/", "javascript", "json")):
            continue
        body = resp.read().decode("utf-8", errors="replace")
    hits = re.findall(r"(?:<!--.*?-->|/\*.*?\*/|(?:^|\s)//[^\n]*|picoCTF\{[^}]+\})", body, re.S)
    if hits:
        print(f"[{full_url}] -> {hits}")
```

Notice two practical details in that script: `urljoin` handles relative paths, root-relative `/assets/...` paths, and external CDN URLs cleanly, while checking `Content-Type` avoids trying to regex-scan `.png` icons or `.woff2` fonts referenced by `<link rel="icon">` or `preload` tags. In browser DevTools, enabling **Disable cache** under the **Network** tab and filtering by `JS`/`CSS` forces fresh `200 OK` fetches instead of `304 Not Modified` cache hits, while the **Sources** tab lets you search across all loaded files at once with `Ctrl+Shift+F`.

---

## Front-End Pipeline Hardening & CI Checks

Client-side reconnaissance works in production for the exact same reason it works here: anything shipped to the browser is readable by anyone with `curl`. Real engineering teams routinely leak internal staging hostnames, feature-flag names, admin endpoints, or public-client API keys inside HTML templates, compiled JS bundles, and exposed `.js.map` source maps.

- **Strip comments and lock down source maps:** Configure Vite, Webpack, or esbuild to strip comments in production builds and either set `sourcemap: "hidden"` (uploading `.map` files solely to private error trackers like Sentry) or block `*.map` at the CDN/reverse proxy.
- **Keep secrets off client bundles:** Anything prefixed with `VITE_*`, `NEXT_PUBLIC_*`, or `REACT_APP_*` is inlined verbatim into browser-facing JS at build time; keep privileged credentials strictly behind server-side API routes.
- **Scan build artifacts in CI:** Run automated secret scanners (`gitleaks` or `trufflehog`) against the final `dist/` output before deploying static assets, and enforce Subresource Integrity (`integrity="sha384-..."`) on any third-party `<script>` or `<link>` loaded from external CDNs.

Until next time — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/utumno/sui.gif)
