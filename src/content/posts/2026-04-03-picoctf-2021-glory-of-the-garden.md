---
title: "picoCTF 2021 — Glory of the Garden"
description: "Forensics triage walkthrough for picoCTF 2021 Glory of the Garden: spotting trailing ASCII strings appended past a JPEG EOI marker."
pubDate: "2026-02-17"
slug: "picoctf-2021-glory-of-the-garden"
category: "Forensics"
series: "picoctf"
seriesOrder: 23
difficulty: "Beginner"
tags: ["picoctf", "forensics", "steganography", "bash-cli", "threat-hunting", "polyglot"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2021 — Glory of the Garden

Halloo **SuiiKawaii** dessu!! Sometimes the simplest triage command wins in 2 seconds flat — let us solve **picoCTF 2021 — Glory of the Garden**!

![Suisei](/assets/images/picoctf/suisei-3.gif)

## Task

You download `garden.jpg`, described as containing "more than it seems."

---

## A little bit of Theory

- Every JPEG ends with the two-byte End-Of-Image (`EOI`) marker `FF D9`.
- Plain ASCII text appended after `FF D9` does not corrupt the picture, yet `strings` and `xxd` expose it immediately.

---

## Solution

### 1. Check printable strings at the end of the file

```bash
strings garden.jpg | tail -n 10
# Here is a flag "picoCTF{more_than_m33ts_the_3y3_...}"
```

### 2. Confirm exact byte location with `xxd`

```bash
xxd garden.jpg | tail -n 8
```

---

## Troubleshooting & Defense

- Make `file`, `exiftool`, `strings | grep -i pico`, and `binwalk` your automatic 10-second forensics triage checklist.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
