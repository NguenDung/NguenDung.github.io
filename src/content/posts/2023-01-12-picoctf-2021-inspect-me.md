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

A web browser is just an HTTP client with a rendering engine strapped to it. Every HTML template, stylesheet, font, and JavaScript file required to paint a page has to cross the network in readable bytes and land in the user's memory. **picoCTF — Insp3ct0r** builds an entire puzzle around that single fact: a quiet two-tab static site hides nothing on a backend server, yet splits its flag across three separate client-side files (`index.html`, `mycss.css`, and `myjs.js`).

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## How the Browser Resolves Page Assets

When you visit a URL, the server does not send one monolithic UI package—it sends an entry HTML document, and the browser's parser fires follow-up HTTP requests for every linked asset it encounters:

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

In a browser, pressing `F12` (`Ctrl+Shift+I`) opens DevTools so you can inspect the **Network** waterfall or browse loaded files under **Sources**. From the terminal, `curl -i` shows the exact HTTP headers and raw response body before JavaScript executes or CSS hides elements—an important distinction, because DevTools' **Elements** tab reflects the *live mutated DOM* after scripts run, whereas `curl` (or **View Page Source**) preserves the original server response:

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

HTML comments (`<!-- ... -->`) are parsed into `Comment` DOM nodes and skipped during layout, so nothing appears on screen—yet every byte still sits in the HTTP payload.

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

Stitching the three fragments together gives the flag. On a tiny static site, checking three files by hand takes ten seconds. On a modern single-page application (SPA) built with Vite or Webpack, a single landing page might trigger 30+ dynamically imported chunks, WebAssembly workers, and CSS modules.

A short Python audit script automates that sweep—enumerating `<link>` and `<script>` assets, checking both `<!-- -->` and `/* */` comments, and flagging any `sourceMappingURL` directives or `//` comments that point to unminified code:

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

- **Lazy-loaded chunks aren't in initial HTML:** Dynamic `import("./adminPanel.js")` calls only appear inside the main bundle or fire when you click a route. Watching the DevTools **Network** tab while interacting with the UI (or grepping the main bundle for chunk filenames) catches assets that static HTML regexes miss.
- **Minifiers strip ordinary comments, not `/*!` banners or strings:** Production bundlers (`esbuild`, `terser`) discard `//` and `/*` comments by default, unless marked with `/*!` (legal headers). Secrets in production usually survive inside string literals—API base URLs, feature flags, or misconfigured environment variables—rather than comments.

---

## Real-World Failure Mode: Source Maps & Inlined Env Vars

While splitting a flag across comments is a beginner CTF setup, the exact same trust-boundary mistake causes real data leaks every week in production frontends:

1. **Exposed `.js.map` files:** If your build emits public source maps, anyone who requests `app.bundle.js.map` recovers your original TypeScript/JSX directory tree, variable names, and inline developer comments.
2. **Build-time env var inlining:** Frameworks substitute `VITE_*` (Vite) and `NEXT_PUBLIC_*` (Next.js) prefixes directly into client JavaScript during compilation. Putting a private service key or admin secret under those prefixes ships it to every visitor.
3. **Unintended dotfile or backup exposure:** Misconfigured static servers sometimes serve `.git/config`, `.env.local`, or `.swp` editor files right alongside `index.html`.

---

## Production Hardening & Detection

Configure your bundler to generate hidden source maps (so crash trackers like Sentry can still symbolicate errors internally without advertising `sourceMappingURL` in public JS) and deny `.map` or backup extensions at the reverse proxy:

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

Finally, integrate secret scanning (`gitleaks` or `trufflehog`) against your *compiled* `dist/` output in CI—not just your Git commits—and alert on web access logs showing automated sweeps for `/*.js.map`, `/.env`, or `/.git/HEAD`. Anything the browser needs to render belongs in public; anything sensitive belongs strictly behind server-side authorization.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
