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

If you load a web page in Chromium and compare `curl -s` output byte-for-byte against the **Elements** panel, they rarely match. An HTML5 parser following the WHATWG tree-construction spec auto-closes missing tags, normalizes attributes, converts `<!-- ... -->` into `Comment` DOM nodes (`nodeType === 8`) hidden from CSS layout, and immediately lets JavaScript mutate or wipe nodes on mount. Reading raw bytes straight off the wire before the browser renders anything is the habit behind **Inspect HTML** and **Includes** from **picoCTF 2022**.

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

**Inspect HTML** hides its flag inside an HTML comment (`<!-- ... -->`) in the root response. **Includes** leaves `/` clean and splits the flag across two external files: part 1 inside a CSS comment in `style.css`, and part 2 inside a JavaScript comment in `script.js`. Understanding that split—one origin, multiple independent HTTP responses, three different comment syntaxes, and distinct MIME types—matters far beyond CTFs whenever you audit single-page apps, multi-bundle frontends, or static hosting buckets.

Browser URL resolution also introduces subtle edge cases worth keeping in mind during recon. Relative references like `href="style.css"` resolve against the current directory path unless an HTML `<base href="...">` tag overrides the resolution base, whereas root-relative `/style.css` always anchors to the origin root. In real targets behind reverse proxies or path-prefixed gateways, missing that `<base>` tag sends manual `curl` requests to the wrong path and produces misleading `404` responses.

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

Why bother with `curl -i` instead of only hitting `Ctrl+U` (View Page Source)? First, headers expose server stacks (`Server`, `X-Powered-By`), caching rules (`Cache-Control`, `ETag`), MIME enforcement (`X-Content-Type-Options: nosniff`), and security policies (`Content-Security-Policy`, `X-Frame-Options`). Second, `curl` does not follow `window.location` JavaScript redirects or execute DOM-wiping scripts, so comments or server-rendered template fragments that client-side frameworks overwrite during hydration remain visible in the initial HTTP payload. Adding `--compressed` sends `Accept-Encoding: gzip, deflate, br` and transparently decodes compressed bodies so you never mistake binary gzip streams for garbled output.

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

Concatenating both fragments reassembles the flag. Notice a subtle parser trap for scripted recon: comment rules differ strictly across MIME types. HTML uses `<!-- ... -->`; JavaScript allows both `//` and `/* ... */`; **CSS Syntax Level 3 only defines `/* ... */`**. Developers who forget that and write `// disabled` inside a `.css` file don't create a comment—the CSS parser treats `//` as an invalid token and silently drops or corrupts the next rule. Meanwhile, naive `grep "//"` over minified JS bundles trips endlessly on URLs inside string literals (`"https://..."`), so regexes need anchoring or proper lexing before you trust automated hits.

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

Notice two practical details in that script: `urljoin` handles relative paths, root-relative `/assets/...` paths, `<base>` overrides if extracted, and external CDN URLs cleanly, while checking `Content-Type` prevents regex-scanning binary `.png` icons or `.woff2` fonts referenced by `<link rel="icon">` or `<link rel="preload" as="font">`. A real production caveat: modern apps also ship `<link rel="modulepreload">` hints and dynamically `import()` hashed chunks (`assets/admin-3f9a1c.js`) that never appear in initial HTML tags, so static HTML parsing should be paired with inspecting the **Network** tab in DevTools (with **Disable cache** enabled so you inspect fresh `200 OK` payloads rather than `304 Not Modified` stubs) or running `Ctrl+Shift+F` across all loaded resources in **Sources**.

---

## Front-End Pipeline Hardening & CI Checks

Client-side reconnaissance works in production for the exact same reason it works here: anything shipped to the browser is readable by anyone with `curl`. Real engineering teams routinely leak internal staging hostnames, feature-flag names, admin endpoints, or public-client API keys inside HTML templates, compiled JS bundles, and exposed `.js.map` source maps.

- **Strip comments and lock down bundler output:** Configure esbuild/Vite (`esbuild: { legalComments: "none" }`) or Terser (`format: { comments: false }`) to drop ordinary and license comments from production bundles, and keep `sourcemap: "hidden"` so `.map` files upload solely to private error trackers rather than public CDNs.
- **Keep secrets off client bundles:** Anything prefixed with `VITE_*`, `NEXT_PUBLIC_*`, or `REACT_APP_*` is substituted at build time directly into browser-facing JS; keep privileged tokens, internal staging URLs, and admin keys strictly behind server-side endpoints.
- **Enforce asset integrity and MIME headers:** Serve static files with `X-Content-Type-Options: nosniff`, lock down script origins via `Content-Security-Policy` (`script-src 'self'`), and attach Subresource Integrity (`integrity="sha384-..." crossorigin="anonymous"`) to every third-party `<script>` or `<link>`.
- **Audit compiled artifacts in CI:** Run `trufflehog filesystem dist/` or `gitleaks detect --no-git --source dist/` after `npm run build`, and monitor reverse-proxy logs for automated reconnaissance probing `/*.map` or comment-laden debug paths.

Until next time — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/utumno/sui.gif)
