---
title: "picoCTF 2022 — Inspect HTML & Includes"
description: "Client-side web recon walkthrough for Inspect HTML and Includes: enumerating HTML comments, linked CSS files, and external JavaScript assets."
pubDate: "2026-11-02"
slug: "picoctf-2022-inspect-html-and-includes"
category: "Web"
series: "picoctf"
seriesOrder: 58
difficulty: "Beginner"
tags: ["picoctf", "web", "http", "recon"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — Inspect HTML & Includes

Halloo **SuiiKawaii** dessu!! Classic front-end audit drills from picoCTF 2022: **Inspect HTML** and **Includes** remind you to check **HTML + CSS + JS** together!

![Suisei](/assets/images/bandit/suipad.gif)

## Task

1. **Inspect HTML:** Find the flag inside HTML comments.
2. **Includes:** Reconstruct a split flag hidden across `style.css` and `script.js`.

---

## A little bit of Theory

- Browsers fetch every `<link rel="stylesheet">` and `<script src="...">` openly over HTTP.
- In CLI recon, curling the root page plus its linked `.css` and `.js` assets is fast and scriptable.

---

## Solution

```bash
# Inspect HTML:
curl -s http://<HOST>:<PORT>/ | grep -i pico

# Includes (Part 1 in style.css, Part 2 in script.js):
curl -s http://<HOST>:<PORT>/style.css | tail -n 5
curl -s http://<HOST>:<PORT>/script.js | tail -n 5
```

---

## Troubleshooting & Defense

- In DevTools **Network** tab, reload with `Disable cache` checked so you see every static asset fetched by the page.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
