---
title: "picoCTF — Insp3ct0r: Client-Side Source & Asset Auditing"
description: "Walking through HTML, CSS, and JavaScript bundle inspection in browser DevTools to understand why client-side assets can never hold secrets."
pubDate: "2023-01-20"
slug: "picoctf-2021-inspect-me"
category: "Web"
series: "picoctf"
seriesOrder: 33
difficulty: "Beginner"
tags: ["picoctf", "web", "recon", "http", "ctf"]
featured: false
comments: true
readingTime: 5
---

Open DevTools on a quiet two-tab static page (`My First Website :)`), switch between **Elements**, **Sources**, and **Network**, and you are looking at three very different views of the same HTTP exchange. **Elements** shows the live DOM tree after parsing and script execution; **Network** shows every discrete HTTP transfer across the wire; **Sources** indexes the raw fetched files together so one search spans them all. **picoCTF — Insp3ct0r** uses a harmless three-part flag across `index.html`, `mycss.css`, and `myjs.js` to prove a foundational web rule: anything shipped to a browser lives in client memory.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## How the Browser Resolves Page Assets

During the browser's **Critical Rendering Path**, the HTML tokenizer reads `index.html` top to bottom and dispatches parallel sub-requests as soon as it sees external tags. `<link rel="stylesheet" href="mycss.css">` blocks painting until the CSS Object Model (CSSOM) is built, while a synchronous `<script src="myjs.js">` pauses HTML parsing altogether until the script downloads and executes:

```text
  Browser / curl                         Static Web Server
        |                                        |
        |--- GET / ----------------------------->|
        |<-- 200 OK (index.html + <!-- 1/3 -->) -|
        |                                        |
        |--- GET /mycss.css -------------------->|
        |<-- 200 OK (styles + /* 2/3 */) --------|
        |                                        |
        |--- GET /myjs.js ---------------------->|
        |<-- 200 OK (scripts + /* 3/3 */) -------|
```

In Chromium or Firefox, pressing `F12` (`Ctrl+Shift+I`) opens DevTools. Checking **Disable cache** on the **Network** tab prevents `304 Not Modified` responses from hiding fresh payload updates, and pressing `Ctrl+Shift+F` (or `Cmd+Option+F` on macOS) opens DevTools' global search across every fetched HTML, CSS, and JS resource simultaneously. From the terminal, `curl -i` shows raw HTTP status headers and the original body before JavaScript `innerHTML` or `document.createElement` calls reshape the **Elements** tree—unlike `view-source:`, which still hides response headers:

```bash
$ curl -i -s https://example-ctf.local/
HTTP/1.1 200 OK
Server: nginx/1.18.0
Content-Type: text/html; charset=UTF-8

<!doctype html>
<html>
  <head>
    <title>My First Website :)</title>
    <link rel="stylesheet" type="text/css" href="mycss.css">
    <script type="application/javascript" src="myjs.js"></script>
  </head>
  <body>
    ...
    <!-- Html is neat. Anyways have 1/3 of the flag: picoCTF{tru3_d3 -->
  </body>
</html>
```

HTML comments (`<!-- ... -->`) become `Comment` nodes inside the DOM and never render on screen, yet every byte sits in the raw HTTP response. Note also the difference between `view-source:` (which keeps the initial HTML text) and DevTools' **Elements** panel (which reflects runtime DOM mutations and hides comments if a framework strips or replaces a mount node like `<div id="root"></div>`).

---

## Auditing Linked Stylesheets & Scripts

Following the `<link>` and `<script>` references from `<head>` lets you pull the remaining two assets directly:

```bash
$ curl -s https://example-ctf.local/mycss.css | tail -n 5
footer p {
  font-size: 12px;
}
/* You need CSS to make pretty pages. Here's part 2/3 of the flag: t3ct1v3_0r_ju5t */

$ curl -s https://example-ctf.local/myjs.js | tail -n 5
function openTab(tabName) {
  ...
}
/* Javascript sure is neat. Anyways part 3/3 of the flag: _lucky?<hash>} */
```

Stitching the three fragments together gives the flag. On a tiny static site, checking three files by hand takes ten seconds. On a modern single-page application (SPA) built with Vite or Webpack, a single landing page might trigger 30+ dynamically imported chunks, WebAssembly workers, and CSS modules. Even worse, if an application registers a Service Worker (`navigator.serviceWorker.register(...)`), subsequent reloads can serve cached asset versions straight from browser `CacheStorage` instead of hitting the server, which makes the **Application → Service Workers → Bypass for network** toggle essential during live audits.

A short Python audit script automates that initial sweep—enumerating `<link>` and `<script>` assets, checking both `<!-- -->` and `/* */` comments, and flagging any `sourceMappingURL` directives or `//` comments that point to unminified code:

```python
import re
from urllib.parse import urljoin
import requests

BASE_URL = "https://example-ctf.local/"
session = requests.Session()
html = session.get(BASE_URL, timeout=5).text

assets = re.findall(r'(?:src|href)=["\']([^"\']+\.(?:css|js))["\']', html)
targets = [BASE_URL, *[urljoin(BASE_URL, asset) for asset in dict.fromkeys(assets)]]

for url in targets:
    resp = session.get(url, timeout=5)
    comments = re.findall(r"<!--.*?-->|/\*.*?\*/", resp.text, flags=re.S)
    sourcemaps = re.findall(r"//#\s*sourceMappingURL=(\S+)", resp.text)
    print(f"[{resp.status_code}] {url} -> {len(comments)} block comment(s), {len(sourcemaps)} source map(s)")
    for c in comments:
        print("  ", c.strip()[:90])
```

### Edge Cases That Catch Beginners Off Guard

- **Lazy-loaded chunks aren't in initial HTML:** Dynamic `import("./adminPanel.js")` calls only appear inside the main bundle or fire when you click a route. Watching the DevTools **Network** waterfall while clicking through tabs (or grepping the entry bundle for `.js` chunk paths) catches assets that initial-HTML regexes miss.
- **Regex scraping breaks on real markup quirks:** Simple `src=`/`href=` patterns skip inline `data:` URIs harmlessly, yet can resolve paths wrong if `<base href="...">` shifts the document base or if attributes omit quotes (`src=myjs.js`) or span newlines. Using an actual HTML tokenizer (`BeautifulSoup` or `html.parser`) avoids fragile pattern edge cases.
- **Minifiers strip ordinary comments, not `/*!` banners or strings:** Production bundlers (`esbuild`, `terser`) discard `//` and `/*` comments by default, unless marked with `/*!` (legal banners). Secrets in production usually survive inside string literals—API base URLs, feature flags, or misconfigured environment variables—rather than comments.

---

## Real-World Failure Mode: Source Maps & Inlined Env Vars

While splitting a flag across comments is a beginner CTF setup, the exact same trust-boundary mistake causes real data leaks every week in production frontends:

1. **Exposed `.js.map` source maps:** A `.js.map` file is a JSON document containing `version`, `sources`, `names`, `mappings`, and often `sourcesContent`—an inline copy of every original TypeScript/JSX source file, complete with developer `// TODO` comments and internal route names. Anyone who fetches `app.bundle.js.map` reconstructs your pre-minified frontend codebase verbatim.
2. **Build-time env var inlining:** Frameworks substitute `VITE_*` (Vite) and `NEXT_PUBLIC_*` (Next.js) prefixes directly into client JavaScript during compilation. Putting a private service key or admin secret under those prefixes ships it to every visitor.
3. **Unintended dotfile or backup exposure:** Misconfigured static servers or S3/CDN sync jobs sometimes publish `.git/config`, `.env.local`, or `.swp` editor swap files right alongside `index.html`.

---

## Production Hardening & Detection

Configure your bundler to generate hidden source maps—meaning `.map` files still compile onto disk so your CI pipeline can upload them privately to Sentry or Datadog, while the public `.js` bundle omits the `//# sourceMappingURL=` footer—and explicitly deny `.map`, dotfile, or editor backup extensions at the reverse proxy:

```ts
// vite.config.ts
export default {
  build: {
    sourcemap: "hidden",
  },
};
```

```nginx
# Block unintended exposure of source maps and backup artifacts in production
location ~* \.(map|bak|swp)$ {
    deny all;
    return 404;
}
```

Finally, verify your deployed headers with `curl -I https://your-app.example/assets/index.js.map` (confirming `404` or `403`, never `200`), run `gitleaks` or `trufflehog` against your *compiled* `dist/` output in CI—not just Git commits—and alert on web access logs showing automated sweeps for `/*.js.map`, `/.env`, or `/.git/HEAD`. Keep in mind that obfuscation or minification is never an access control: anything the browser needs to render belongs in public, and anything sensitive belongs strictly behind server-side authorization.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
