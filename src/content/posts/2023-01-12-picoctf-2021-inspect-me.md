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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're auditing **picoCTF — Insp3ct0r**, a classic beginner web challenge that highlights one of the most important truths in web security: any asset delivered to a user's browser—HTML, CSS, JavaScript, or source maps—is completely public.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Challenge Context

In **Insp3ct0r**, you are pointed to a lightweight static website with two tabs (*What* and *How*) and no visible login forms, API endpoints, or database errors. At first glance, the page looks harmless. However, the challenge asks you to inspect the site carefully because the flag has been split across three distinct client-side files:

1. The HTML document (`index.html`)
2. The stylesheet (`mycss.css`)
3. The script bundle (`myjs.js`)

While splitting a flag across source comments is a CTF trope, the underlying mistake shows up constantly in production web apps: engineers leaving internal staging hostnames, hardcoded feature flags, debug endpoints, or third-party API keys inside frontend code.

---

## Initial Recon & HTTP Asset Discovery

In a browser, pressing `F12` (`Ctrl+Shift+I`) opens **DevTools**, where the **Elements**, **Sources**, and **Network** tabs reveal every file downloaded during page load. From the terminal, `curl` gives an even faster, scriptable view of the raw bytes before the browser executes or hides anything:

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

Notice two things right away:

- Even though HTML comments (`<!-- ... -->`) never render visually in the viewport, they remain verbatim in the HTTP response body.
- The `<head>` explicitly references two additional static assets: `mycss.css` and `myjs.js`.

---

## Auditing Linked CSS and JavaScript Assets

Once you know which files the page loads, fetch each referenced asset directly. Both CSS and JavaScript support block comments (`/* ... */`) and line comments (`// ...`) that browsers ignore at runtime while still downloading in full:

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

Concatenating the three fragments yields the complete flag. More importantly, this workflow scales cleanly when a real single-page application (SPA) loads dozens of chunked JS files. Instead of clicking through every file manually in DevTools, a small Python script can enumerate `<link>` and `<script>` tags, fetch each asset, and flag comments or `sourceMappingURL` directives automatically:

```python
import re
from urllib.parse import urljoin
import requests

BASE_URL = "https://example-ctf.local/"
html = requests.get(BASE_URL, timeout=5).text

assets = re.findall(r'(?:src|href)=["\']([^"\']+\.(?:css|js))["\']', html)
for path in [BASE_URL, *[urljoin(BASE_URL, a) for a in assets]]:
    body = requests.get(path, timeout=5).text
    comments = re.findall(r'<!--.*?-->|/\*.*?\*/', body, flags=re.S)
    print(f"[{path}] found {len(comments)} block comment(s)")
    for c in comments:
        print("  ", c.strip()[:90])
```

---

## Production Reality: Source Maps & Build Artifacts

In modern frontend pipelines (Vite, Webpack, Next.js), developers rarely hand-write comments containing secrets—instead, they accidentally ship **JavaScript source maps** (`.js.map`). A `.map` file reconstructs the original unminified TypeScript or JSX tree, complete with internal comments, route tables, and validation logic.

If you deploy static bundles behind Nginx or a CDN, verify that your build disables public source maps (or stores them privately for error trackers like Sentry) and explicitly blocks `.map` requests in production:

```nginx
# Block unintended exposure of source maps and backup artifacts in production
location ~* \.(map|bak|swp)$ {
    deny all;
    return 404;
}
```

At the build layer (for example, in `vite.config.ts`), set `build.sourcemap: "hidden"` so crash reporters can still symbolicate stack traces without publishing `//# sourceMappingURL=...` headers to anonymous visitors.

---

## Hardening & Key Takeaways

- **Treat the browser as an untrusted environment:** Any value sent over HTTP to render a UI—whether in HTML comments, CSS custom properties, `window.__INITIAL_STATE__`, or minified JS—is readable by anyone with `curl` or DevTools.
- **Keep authorization and secrets strictly server-side:** Never gate admin routes, API tokens, or validation flags exclusively in frontend JavaScript.
- **Scan compiled `dist/` outputs in CI:** Run secret scanners (`gitleaks` or `trufflehog`) against your *built* static directory before deployment, not just your Git history, to catch accidentally bundled `.env` variables (`VITE_*`, `NEXT_PUBLIC_*`) and unstripped source maps.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
