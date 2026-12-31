---
title: "picoCTF 2024 — WebDecode"
description: "Web reconnaissance walkthrough for picoCTF 2024 WebDecode: auditing every linked HTML page in DevTools and decoding a hidden Base64 attribute in about.html."
pubDate: "2026-03-10"
slug: "picoctf-2024-webdecode"
category: "Web"
series: "picoctf"
seriesOrder: 13
difficulty: "Beginner"
tags: ["picoctf", "web", "http", "encoding", "recon"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 4
---

# picoCTF 2024 — WebDecode

Halloo **SuiiKawaii** dessu!! Today we are tackling **picoCTF 2024 — WebDecode**, a clean beginner web reconnaissance challenge that teaches a surprisingly important habit: never stop inspecting after `index.html`. Even static marketing sites hide developer leftovers, debug metadata, and encoded strings inside secondary routes!

![Suisei WebDecode](/assets/images/picoctf/suisei-3.gif)

---

## Challenge Context

The challenge description asks a straightforward question: *"Do you know how to use the web inspector?"* When you spin up the challenge instance, the browser renders a lightweight three-page static website with navigation links to:

- **Home** (`/index.html`)
- **About** (`/about.html`)
- **Contact** (`/contact.html`)

There are no login forms, no query parameters, and no backend API endpoints to fuzz. Everything happens in plain HTTP responses and client-side HTML/CSS/JS assets served directly by the web server.

---

## Initial Recon & Page Enumeration

When approaching any web challenge—or performing surface enumeration during a real engagement—start by pulling the landing page headers and listing every linked route, stylesheet, and script rather than clicking blindly in the UI.

```bash
$ curl -sI http://titan.picoctf.net:55123/index.html
HTTP/1.1 200 OK
Server: Apache/2.4.57 (Debian)
Content-Type: text/html; charset=UTF-8
Content-Length: 1482

$ curl -s http://titan.picoctf.net:55123/index.html | grep -Eo '(href|src)="[^"]+"'
href="style.css"
href="index.html"
href="about.html"
href="contact.html"
```

Inspecting `index.html` and `contact.html` turns up standard semantic markup—headings, navigation anchors, and placeholder copy—with no HTML comments or suspicious JavaScript handlers. Moving down the enumerated list, we fetch `about.html` next:

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>About</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <header>
    <nav>
      <a href="index.html">Home</a>
      <a href="about.html">About</a>
      <a href="contact.html">Contact</a>
    </nav>
  </header>
  <section class="about" notify_true="cGljb0NURnt3ZWJfc3VjYzNzc2Z1bGx5X2QzYzBkZWRfMDdiY2Q4Mn0=">
    <h1>About Us</h1>
    <p>We build clean, minimal static sites.</p>
  </section>
</body>
</html>
```

Right inside the `<section>` tag on `about.html`, an unusual non-standard attribute stands out immediately: `notify_true="..."`.

---

## Root Cause: Client-Side Source & Custom Attribute Exposure

Two distinct clues point straight to the solution:

1. **Non-standard DOM metadata:** HTML5 permits custom attributes prefixed with `data-*`, whereas `notify_true` is an arbitrary custom attribute ignored by the browser renderer. Because it alters nothing visually on screen, a casual user browsing the rendered page will never notice it—yet any HTTP client or DevTools **Elements** tab exposes it in plaintext.
2. **Base64 signature prefix:** Look at the leading characters of the attribute value: `cGljb0NURnt`. In Base64, every 3 ASCII bytes encode into 4 Base64 characters:
   - `pic` (`0x70 0x69 0x63`) encodes to `cGlj`
   - `oCT` (`0x6f 0x43 0x54`) encodes to `b0NU`
   - `F{` (`0x46 0x7b`) begins with `Rnt`
   Whenever you spot `cGljb0NURnt` in a CTF artifact, you are almost certainly looking at a Base64-encoded `picoCTF{...}` string.

This mirrors a real-world AppSec anti-pattern: developers often tuck feature flags, internal build IDs, or encoded tokens into custom HTML attributes, hidden `<input>` fields, or inline `<script>` variables assuming "nobody looks at raw HTML."

---

## Step-by-Step Analysis & Verification

You can inspect and decode the attribute directly in browser DevTools (`F12` → **Elements** → expand `<section class="about">`, then run `atob(...)` in the **Console**), or reproduce the entire extraction deterministically from the terminal:

```bash
$ curl -s http://titan.picoctf.net:55123/about.html \
  | grep -oP 'notify_true="\K[^"]+' \
  | base64 -d
picoCTF{web_succ3ssfully_d3c0ded_07bcd82}
```

For multi-page static sites where manual `curl` + `grep` gets tedious, a small Python script using standard-library `html.parser` can crawl internal HTML links and flag every non-standard attribute across all pages automatically:

```python
from html.parser import HTMLParser
from urllib.parse import urljoin
import urllib.request

STANDARD_ATTRS = {"class", "id", "href", "src", "rel", "lang", "charset", "name", "content", "type"}

class ReconParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = set()
        self.weird_attrs = []

    def handle_starttag(self, tag, attrs):
        for k, v in attrs:
            if k == "href" and v and v.endswith(".html"):
                self.links.add(v)
            elif k not in STANDARD_ATTRS:
                self.weird_attrs.append((tag, k, v))

base = "http://titan.picoctf.net:55123/"
for page in ["index.html", "about.html", "contact.html"]:
    html = urllib.request.urlopen(urljoin(base, page), timeout=5).read().decode()
    parser = ReconParser()
    parser.feed(html)
    for tag, attr, val in parser.weird_attrs:
        print(f"[{page}] <{tag}> {attr}={val}")
```

Running that against the challenge server immediately isolates `[about.html] <section> notify_true=...` without guessing.

---

## Hardening & Key Takeaways

- **Enumerate every reachable resource:** Never judge a web target solely by its homepage. Always inspect linked subpages, stylesheets, client-side JavaScript bundles, `robots.txt`, and `sitemap.xml`.
- **Encoding is not confidentiality:** Base64 (along with Hex and URL encoding) only changes data representation for safe transport. Anyone who receives the HTTP response can decode it in milliseconds.
- **Strip debug attributes in build pipelines:** Use production HTML/JS minifiers and template linters to strip unintended attributes, comments, and staging metadata before deploying static bundles.

---

## Thanks for reading!

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
