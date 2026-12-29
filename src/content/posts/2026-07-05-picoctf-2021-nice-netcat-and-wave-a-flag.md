---
title: "picoCTF 2021 — Nice Netcat & Wave a Flag"
description: "Linux CLI fundamentals walkthrough for Nice Netcat (ASCII decimal stream decoding) and Wave a Flag (executable permissions & -h CLI help flag)."
pubDate: "2026-11-24"
slug: "picoctf-2021-nice-netcat-and-wave-a-flag"
category: "Linux"
series: "picoctf"
seriesOrder: 61
difficulty: "Beginner"
tags: ["picoctf", "linux", "bash-cli", "networking", "encoding"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2021 — Nice Netcat & Wave a Flag

Halloo **SuiiKawaii** dessu!! Two classic Linux starter drills from picoCTF 2021: **Nice Netcat** (decoding decimal ASCII over TCP) and **Wave a Flag** (`chmod +x` & `-h`)!

![Suisei](/assets/images/manpage/suipad.gif)

## Task

1. **Nice Netcat:** Connect via `nc` to receive a vertical list of decimal ASCII codes.
2. **Wave a Flag:** Inspect executable binary `warm` and pass `-h`.

---

## A little bit of Theory

- Piping `nc` straight into Python `chr(int(line))` converts decimal byte streams cleanly.
- Always run `chmod +x` and check `-h` / `--help` on unfamiliar CLI binaries.

---

## Solution

```bash
# 1. Nice Netcat — decode decimal ASCII stream directly:
nc mercury.picoctf.net <PORT> | python3 -c 'import sys; print("".join(chr(int(x)) for x in sys.stdin if x.strip()))'

# 2. Wave a Flag:
chmod +x warm
./warm -h
```

---

## Troubleshooting & Defense

- Remember `112 105 99 111` in decimal = `p i c o` in ASCII!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
