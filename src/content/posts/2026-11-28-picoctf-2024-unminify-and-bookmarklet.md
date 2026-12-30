---
title: "picoCTF 2024 — Unminify & Bookmarklet"
description: "Web source analysis walkthrough for picoCTF 2024 Unminify & Bookmarklet: inspecting minified HTML/CSS, browser DevTools formatting, and JavaScript bookmarklets."
pubDate: "2025-10-12"
slug: "picoctf-2024-unminify-and-bookmarklet"
category: "Web"
series: "picoctf"
seriesOrder: 6
difficulty: "Beginner"
tags: ["picoctf", "web", "http", "recon", "ctf", "xss"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2024 — Unminify & Bookmarklet

Halloo **SuiiKawaii** dessu!! Before diving into server-side web bugs, every CTF player should master **client-side recon** in DevTools and the CLI. Today we're knocking out two fast, classic **picoCTF 2024** web warm-ups: **Unminify** and **Bookmarklet**!

![Suisei Web](/assets/images/picoctf/suisei-7.gif)

## Task

1. **Unminify:**
   > *"I don't like scrolling down to read the code of my website, so I've squished it. As a bonus, my pages load faster!"*
2. **Bookmarklet:**
   > *"Why search for the flag when I can make a bookmarklet to print it for me?"*

Both challenges spin up a lightweight web instance where everything you need is already delivered to your browser — you just need to inspect and format it properly.

---

## A little bit of Theory

- **Minification** strips whitespace, line breaks, and indentation from HTML/CSS/JavaScript to reduce payload size. It is **not** security or obfuscation: browsers still parse the exact same DOM, and both DevTools (`Pretty-print {}`) and CLI tools (`curl`, `grep`) read it instantaneously.
- **Bookmarklets** are small JavaScript snippets stored as a browser bookmark with the `javascript:` URL scheme. Running a bookmarklet executes that JavaScript in the context of the currently open tab — or you can inspect and run the pure decoding logic safely inside the browser **DevTools Console** (or `node`).

---

## Solution

### Part A — Solving Unminify

#### Option 1: Browser DevTools
1. Open the challenge URL in your browser and press **`Ctrl + U`** (*View Page Source*) or **`F12` → Sources**.
2. Click the **`{}` (Pretty-print)** icon in DevTools to expand the single-line HTML back into clean indented blocks.
3. Press **`Ctrl + F`** and search for `picoCTF{` — the flag sits right inside a `<p class="picoCTF{...}">` attribute!

#### Option 2: One-liner with `curl` & `grep`
When you just want speed during a CTF, pull the HTML straight from your terminal:

```bash
curl -s http://<challenge-host>:<port>/ | grep -oE 'picoCTF\{[^}]+\}'
```

Zero scrolling required!

---

### Part B — Solving Bookmarklet

1. Open the challenge page — it displays a short `javascript:(function() { ... })();` snippet right inside a text box.
2. Read the snippet carefully before running anything (good habit in real security audits!): you'll see an encrypted string and a tiny character-shift loop that ends with `alert(decryptedFlag)`.
3. Either:
   - Paste the `javascript:(function(){...})();` snippet as the URL of a temporary bookmark and click it while on the page, **OR**
   - Open **DevTools Console (`F12`)**, copy only the `(function(){ ... })();` body, and press **Enter** — the alert box pops immediately with the `picoCTF{...}` flag!

```bash
# You can even evaluate pure string-decoding logic locally with Node.js
# after replacing alert(...) with console.log(...)
node decode.js
```

---

## Troubleshooting & Defense

- **Browser strips `javascript:` when pasted in the address bar?** Modern Chromium/Firefox browsers strip the `javascript:` prefix on paste to protect users from Self-XSS — either re-type `javascript:` manually or run the script body in DevTools Console.
- **Real-world AppSec lesson:** Never store API keys, admin flags, or business secrets in minified HTML/JS bundles. Anything shipped to the client is public by definition.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
