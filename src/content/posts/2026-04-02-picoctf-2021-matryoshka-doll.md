---
title: "picoCTF 2021 — Matryoshka Doll"
description: "File carving walkthrough for picoCTF 2021 Matryoshka Doll: recursively unpacking nested ZIP archives hidden inside PNG images using binwalk."
pubDate: "2026-02-05"
slug: "picoctf-2021-matryoshka-doll"
category: "Forensics"
series: "picoctf"
seriesOrder: 22
difficulty: "Beginner"
tags: ["picoctf", "forensics", "polyglot", "bash-cli"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2021 — Matryoshka Doll

Halloo **SuiiKawaii** dessu!! Just like Russian nesting dolls, **picoCTF 2021 — Matryoshka Doll** hides PNG inside ZIP inside PNG four layers deep!

![Suisei](/assets/images/picoctf/suisei-2.gif)

## Task

You download `dolls.jpg` (actually a PNG image). Your goal is to peel back every embedded archive until you uncover `flag.txt`.

---

## A little bit of Theory

- PNG decoders stop reading at the `IEND` chunk, so an appended ZIP archive (`PK\x03\x04`) rides invisibly at the tail of the file.
- `binwalk -e --matryoshka` (or `-eM`) recursively extracts nested embedded archives automatically!

---

## Solution

### 1. Inspect the first layer

```bash
file dolls.jpg
binwalk dolls.jpg
# Zip archive data ... base_images/2_c.jpg
```

### 2. Extract recursively with `binwalk -eM`

```bash
binwalk -eM dolls.jpg
find _dolls.jpg.extracted -name "flag.txt" -exec cat {} +
```

---

## Troubleshooting & Defense

- Prefer manual control? Run `unzip` on each nested `.jpg` layer (`2_c.jpg` → `3_c.jpg` → `4_c.jpg` → `flag.txt`).
- Always inspect nested archive sizes first in untrusted files to avoid zip-bomb expansion.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
