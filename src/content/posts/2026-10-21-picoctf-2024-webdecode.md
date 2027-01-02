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
readingTime: 5
---

# picoCTF 2024 — WebDecode

Most web vulnerabilities don't hide behind exotic memory corruption—they sit right in the gap between what a browser *renders* and what the server *delivers*. HTML parsers are remarkably forgiving: when an element carries an unfamiliar attribute, the browser silently attaches it to the DOM node, omits it from the visual layout, and moves on. Anyone pressing `Ctrl+U`, inspecting the DOM tree, or piping `curl` to stdout sees everything the visual page concealed. **picoCTF 2024 — WebDecode** (by **SuiiKawaii**) is a crisp exercise in building that habit: enumerate every linked route, inspect raw attributes, and decode transport encodings deterministically.

![Suisei WebDecode](/assets/images/picoctf/suisei-6.gif)

---

## Crawling Beyond the Landing Route

The challenge prompt asks whether you know how to use the web inspector, pointing to a three-page static site with links to `/index.html`, `/about.html`, and `/contact.html`. There are no login forms, query strings, or backend APIs. Even on a site this small, a common beginner mistake is checking `index.html` in DevTools, finding ordinary semantic markup, and assuming the challenge requires brute-forcing hidden directories.

Instead, start from the command line by inspecting HTTP response headers and extracting every local `href` and `src` reference so you build a complete route inventory before guessing:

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

Both `index.html` and `contact.html` contain standard navigation links, headings, and placeholder paragraphs, with no HTML comments or inline scripts. Notice also the `Server: Apache/2.4.57 (Debian)` and `Content-Type: text/html; charset=UTF-8` headers returned by `curl -sI`—early header fingerprinting tells you immediately that responses are static files served directly off disk rather than compressed API JSON or server-side redirects. One habit worth keeping during web recon is comparing raw HTTP output (`curl`) against the live browser DOM: client-side hydration frameworks often read and delete bootstrap attributes on mount, so `curl` preserves markup that disappears from DevTools **Elements** after JavaScript executes. Fetching `about.html` reveals the anomaly tucked directly onto the `<section>` element:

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

---

## Inside the HTML5 Parser & Base64 Bit Packing

Two browser and encoding mechanics explain why this pattern shows up constantly in both CTFs and real-world client-side security reviews:

1. **Unrecognized attributes survive tokenization intact:** Under the WHATWG HTML5 parsing specification, unknown attributes like `notify_true` are never stripped during tree construction. The parser inserts them directly into the element's `NamedNodeMap` (`element.attributes`), making them readable via `element.getAttribute("notify_true")`, CSS attribute selectors (`section[notify_true]`), or raw HTTP inspection, while contributing zero pixels to layout. Modern specs reserve `data-*` for custom metadata—and frameworks routinely emit attributes like `v-cloak`, `x-data`, or hydration IDs—yet neither standard `data-*` attributes nor arbitrary names offer any confidentiality once served to the client.
2. **Fingerprinting `cGljb0NURnt` before running a decoder:** Standard Base64 (RFC 4648) packs every 3 input bytes (24 bits) into four 6-bit indices mapped onto `A-Z`, `a-z`, `0-9`, `+`, `/`:

```text
ASCII:    p (0x70)       i (0x69)       c (0x63)
Bits:     011100 00  0110 1001  01 100011
6-bit:    [011100] [000110] [100101] [100011]
Index:       28       6        37       35
Base64:       c       G         l        j
```

Following the next bytes (`oCT` -> `b0NU`, `F{...` -> `Rnt...`), the prefix `cGljb0NURnt` is an unmistakable Base64 fingerprint for `picoCTF{`. Notice also the single trailing `=` in `...d3c0ded_07bcd82}=`: when an input's byte length leaves a remainder of 2 bytes modulo 3 (`41 bytes % 3 == 2`), Base64 pads the final 4-character quantum with one `=`; a 1-byte remainder produces `==`. Training your eye to recognize common encoded prefixes—`cGljb0NURnt` for `picoCTF{`, `eyJ` for JSON/JWT objects starting with `{"`, or `PHNjcmlwd` for `<script`—speeds up triage dramatically when auditing large HTML pages or bundled JavaScript.

---

## Automated Attribute Auditing & Edge Cases

In browser DevTools (`F12`), you can inspect `<section class="about">` under **Elements**, select it so DevTools binds `$0` to that node, and run `atob($0.getAttribute("notify_true"))` in the **Console**. To dump every non-standard attribute across the entire rendered DOM in one line, query all elements directly:

```js
[...document.querySelectorAll('*')].flatMap(el =>
  [...el.attributes].filter(a => !['class','id','href','src','rel','lang','charset'].includes(a.name))
    .map(a => `${el.tagName} ${a.name}=${a.value}`)
)
```

From the terminal, reproducing the extraction deterministically with `curl` and `base64` takes a single pipeline:

```bash
$ curl -s http://titan.picoctf.net:55123/about.html \
  | grep -oP 'notify_true="\K[^"]+' \
  | base64 -d
picoCTF{web_succ3ssfully_d3c0ded_07bcd82}
```

On larger static deployments with dozens of templates, checking each route manually misses nested subpages. A compact Python script built on standard-library `html.parser` can spider internal `.html` links, flag non-standard attributes, inspect HTML comments, and handle two subtle decoding edge cases—missing `=` padding and URL-safe Base64 (`-` and `_` in place of `+` and `/`):

```python
import base64
from html.parser import HTMLParser
from urllib.parse import urljoin
import urllib.request

STANDARD_ATTRS = {"class", "id", "href", "src", "rel", "lang", "charset", "name", "content", "type"}

class ReconParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = set()
        self.findings = []

    def handle_starttag(self, tag, attrs):
        for k, v in attrs:
            if k == "href" and v and v.endswith(".html"):
                self.links.add(v)
            elif k not in STANDARD_ATTRS:
                self.findings.append((tag, k, v or ""))

    def handle_comment(self, data):
        if data.strip():
            self.findings.append(("!--", "comment", data.strip()))

def try_b64(value):
    padded = value + "=" * (-len(value) % 4)
    try:
        raw = base64.urlsafe_b64decode(padded.encode("ascii"))
        return raw.decode("utf-8")
    except Exception:
        return None

base = "http://titan.picoctf.net:55123/"
seen, queue = set(), ["index.html"]
while queue:
    page = queue.pop(0)
    if page in seen:
        continue
    seen.add(page)
    html = urllib.request.urlopen(urljoin(base, page), timeout=5).read().decode("utf-8")
    parser = ReconParser()
    parser.feed(html)
    queue.extend(link for link in sorted(parser.links) if link not in seen)
    for tag, attr, val in parser.findings:
        decoded = try_b64(val)
        print(f"[{page}] <{tag}> {attr}={val} decoded={decoded}")
```

Watch out for two practical quirks when scripting this workflow: `grep -oP` depends on GNU `grep` with PCRE support (macOS BSD `grep` lacks `-P`, where `sed` or Python avoids portability surprises), and browser `atob()` rejects URL-safe Base64 or multi-byte UTF-8 unless decoded into a `Uint8Array` via `TextDecoder`.

---

## Production Hygiene & CI Guardrails

- **Enumerate every reachable artifact:** Secondary routes, CSS comments, source maps (`.js.map`), `robots.txt`, and `sitemap.xml` routinely expose staging endpoints, internal feature flags, and developer notes that never show up on the landing page.
- **Treat encoding as transport, not secrecy:** Base64, hex, and URL encoding only make arbitrary bytes safe inside text protocols. Never embed internal tokens, admin flags, or PII in HTML attributes, hidden `<input>` elements, or serialized client-side hydration state assuming visual obscurity protects them.
- **Enforce build-time linting and release checks:** Enable unknown-attribute rules in `html-validate` or `eslint-plugin-react`, strip HTML comments and `.map` files during production bundling, and add a CI `semgrep` or pattern check that blocks deploys containing debug attributes (`data-debug*`, `notify_*`) or staging metadata.

---

## Thanks for reading!

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/utumno/sui.gif)
