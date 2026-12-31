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
readingTime: 4
---

# picoCTF 2022 — Inspect HTML & Includes

Halloo **SuiiKawaii** here! 💙✨ Today we are covering two classic client-side reconnaissance drills from picoCTF 2022: **Inspect HTML** and **Includes**. They look simple on the surface, yet they teach an essential web security habit: treat every rendered HTML page and every static asset it pulls down as a single inspectable bundle.

![Wink](/assets/wink.gif)

---

## Client-Side Asset Graph & Recon Scope

When you open a URL in a browser, the rendered viewport only shows parsed DOM elements—not developer comments, hidden metadata, or external stylesheets and scripts fetched silently in the background. Both challenges demonstrate that gap:

- **Inspect HTML:** Places the flag inside an HTML comment (`<!-- ... -->`) in the main document body.
- **Includes:** Splits the flag across two static assets referenced by `<head>` or `<body>`: `style.css` and `script.js`.

Rather than clicking around in a GUI alone, learning to inspect the raw HTTP response and linked sub-resources from the terminal makes your recon fast, reproducible, and easy to script on multi-page applications.

---

## Inspecting Raw HTTP Responses and HTML Comments

Start by requesting the root page with `curl -i -s` so you see both HTTP response headers (`Server`, `Content-Type`, caching headers) and the unrendered markup:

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

Browser **Inspect Element** views sometimes collapse or hide comments depending on where you look, whereas `curl` (or `View Page Source`, `Ctrl+U`) prints the exact bytes delivered by the web server. Notice also that `curl -i` checks whether the page redirects (`301`/`302`) or serves everything directly over `200 OK`, and reveals whether cache headers or `X-Frame-Options` / `Content-Security-Policy` are configured on the origin.

---

## Reassembling Split Artifacts Across CSS and JavaScript

In **Includes**, fetching `/` shows no flag in the HTML itself, but reveals two external asset references:

```html
<link rel="stylesheet" href="style.css">
<script src="script.js"></script>
```

Because browsers automatically issue separate `GET` requests for every `<link rel="stylesheet">` and `<script src="...">`, we fetch each relative path against the same origin:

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

Concatenating the CSS comment (part 1) and the JavaScript comment (part 2) yields the full flag. Notice how the comment syntax changes per language (`<!-- -->` in HTML, `/* */` in CSS, `//` or `/* */` in JavaScript), which is why grepping only for `<!--` misses secrets tucked inside stylesheets or scripts.

---

## Scripted Enumeration of Linked Resources

On larger targets with dozens of assets, manually curling each file gets tedious quickly. A lightweight Python script using only the standard library (`urllib` and `html.parser`) crawls a target page, discovers all linked stylesheets and scripts, and searches every response for comments or flag markers:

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
html = urlopen(base_url).read().decode("utf-8", errors="replace")
parser = AssetParser()
parser.feed(html)

for path in [""] + parser.assets:
    full_url = urljoin(base_url, path)
    body = urlopen(full_url).read().decode("utf-8", errors="replace")
    hits = re.findall(r"(?:<!--.*?-->|/\*.*?\*/|//[^\n]*|picoCTF\{[^}]+\})", body, re.S)
    if hits:
        print(f"[{full_url}] -> {hits}")
```

In browser DevTools, checking **Disable cache** under the **Network** tab achieves a similar check interactively by forcing the browser to re-fetch every sub-resource on reload, while the **Sources** tab lets you browse the entire static asset tree organized by origin and directory. Pairing DevTools with a quick CLI parser ensures you never miss unrendered comments or split strings across minified files.

---

## Hardening Front-End Build Pipelines

In real web applications, developers frequently leave internal API routes, staging URLs, debug comments, or test credentials inside HTML templates, `.js` bundles, and `.css.map` / `.js.map` source maps. To prevent accidental exposure:

- Configure bundlers (Vite, Webpack, esbuild) to strip comments and disable public `.map` source maps on production builds.
- Keep environment secrets strictly in server-side runtime config—never inside `VITE_*` or `NEXT_PUBLIC_*` client-exposed variables.
- Add automated CI checks (such as secret scanners over `dist/`) before deploying static assets to a CDN.

Until next time — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/advice/suihi.gif)
