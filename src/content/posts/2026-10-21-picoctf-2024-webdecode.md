---
title: "picoCTF 2024 — WebDecode"
description: "Web reconnaissance walkthrough for picoCTF 2024 WebDecode: auditing every linked HTML page in DevTools and decoding a hidden Base64 attribute in about.html."
pubDate: "2026-01-24"
slug: "picoctf-2024-webdecode"
category: "Web"
series: "picoctf"
seriesOrder: 20
difficulty: "Beginner"
tags: ["picoctf", "web", "http", "encoding", "recon"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2024 — WebDecode

Halloo **SuiiKawaii** dessu!! Wrapping up our client-side web recon trio with **picoCTF 2024 — WebDecode** — a great reminder to check **every** page in a site (`index.html`, `about.html`, `contact.html`), not just the landing page!

![Suisei WebDecode](/assets/images/aboutme/suisei.gif)

## Task

> *"Do you know how to use the web inspector?"*

You launch a simple static portfolio website with three navigation links: **Home** (`index.html`), **About** (`about.html`), and **Contact** (`contact.html`).

---

## A little bit of Theory

During web recon, developers sometimes leave debug attributes, comments, or encoded strings tucked inside secondary pages (like `/about.html` or `/contact.html`) rather than the homepage.
- Opening **DevTools (`F12` → Elements / Sources)** or curling every linked HTML route lets you spot non-standard HTML attributes (such as `notify_true="..."`) immediately.

---

## Solution

### 1. Crawl and inspect every page

Navigate to **About** (`about.html`) and press **`Ctrl + U`** (or fetch from CLI):

```bash
curl -s http://<challenge-host>:<port>/about.html
```

Inside the `<section>` element, one suspicious custom attribute jumps right off the screen:

```html
<section class="about" notify_true="cGljb0NURnt3ZWJfc3VjYzNzc2Z1bGx5X2QzYzBkZWRf...}">
```

Spot that classic **`cGljb0NURnt`** prefix again? Instant **Base64** giveaway for `picoCTF{`!

### 2. Decode the Base64 attribute

```bash
echo "cGljb0NURnt3ZWJfc3VjYzNzc2Z1bGx5X2QzYzBkZWRf..." | base64 -d
# picoCTF{web_succ3ssfully_d3c0ded_...}
```

Or pull + extract + decode in one clean shell pipeline:

```bash
curl -s http://<challenge-host>:<port>/about.html \
  | grep -oP 'notify_true="\K[^"]+' \
  | base64 -d
echo ""
```

---

## Troubleshooting & Defense

- **Didn't see anything in `index.html`?** Always enumerate all linked pages (`about.html`, `contact.html`, `style.css`, `*.js`) before moving on.
- **AppSec Habit:** Never treat Base64 encoding in HTML attributes, cookies, or hidden inputs as protection — Base64 is strictly an encoding format, not encryption.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
