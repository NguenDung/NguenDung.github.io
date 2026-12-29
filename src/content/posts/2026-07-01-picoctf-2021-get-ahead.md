---
title: "picoCTF 2021 — GET aHEAD"
description: "HTTP method reconnaissance walkthrough for picoCTF 2021 GET aHEAD: sending a HEAD request with curl -I to inspect custom response headers."
pubDate: "2026-10-26"
slug: "picoctf-2021-get-ahead"
category: "Web"
series: "picoctf"
seriesOrder: 57
difficulty: "Beginner"
tags: ["picoctf", "web", "http", "recon"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2021 — GET aHEAD

Halloo **SuiiKawaii** dessu!! Look at the capitalization in the title: **GET a`HEAD`**!! Let us inspect HTTP verbs cleanly with `curl -I`.

![Suisei](/assets/images/natas/suipad.gif)

## Task

A minimal web page switches colors on `GET` and `POST`, hiding the flag in response headers when queried with a different HTTP method.

---

## A little bit of Theory

- An HTTP **`HEAD`** request asks the server for **headers only** (no response body) — used by caches, crawlers, and health checks.
- `curl -I <url>` sends a `HEAD` request and prints every response header verbatim.

---

## Solution

```bash
curl -I http://mercury.picoctf.net:<PORT>/index.php
# HTTP/1.1 200 OK
# flag: picoCTF{r3j3ct_th3_du4l1ty_...}
```

---

## Troubleshooting & Defense

- Always audit non-standard HTTP methods (`HEAD`, `OPTIONS`, `PUT`, `PATCH`) during web recon — developers often forget to apply middleware uniformly across all verbs!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
