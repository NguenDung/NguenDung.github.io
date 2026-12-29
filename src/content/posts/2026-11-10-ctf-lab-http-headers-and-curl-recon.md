---
title: "CTF Field Lab — HTTP Reconnaissance & curl Power Flags"
description: "Web AppSec field guide to curl power options: inspecting headers, cookies, redirects, custom HTTP verbs, JSON requests, and response timing."
pubDate: "2026-04-16"
slug: "ctf-lab-http-headers-and-curl-recon"
category: "Web"
series: "ctf-labs"
seriesOrder: 10
difficulty: "Beginner"
tags: ["ctf-labs", "web", "http", "recon", "cookies-sessions"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 4
---

# CTF Field Lab — HTTP Reconnaissance & curl Power Flags

Halloo **SuiiKawaii** dessu!! Before firing up heavy GUI proxies, **`curl`** answers 80% of quick web CTF questions straight from your shell!

![Suisei](/assets/images/aboutme/suisei.gif)

## Task

Master the essential `curl` flags for inspecting headers, cookies, redirects, and APIs cleanly.

---

## A little bit of Theory

- `-i` shows response headers + body; `-I` sends `HEAD`; `-v` prints the full TLS + request + response wire transcript.
- `-L` follows `301/302` redirects (omit `-L` when checking secrets hidden inside a redirect body like Natas 22!).

---

## Solution

```bash
# Inspect full request & response headers without following redirects
curl -i http://target.lab/

# Send custom headers and cookies
curl -s -H "Referer: http://target.lab/admin" -b "role=guest" http://target.lab/

# Save & reuse session cookies automatically (-c jar, -b jar)
curl -s -c cookies.txt -b cookies.txt -X POST -d "user=demo" http://target.lab/login

# Send JSON cleanly
curl -s -H "Content-Type: application/json" -d '{"id": 1}' http://target.lab/api
```

---

## Troubleshooting & Defense

- Pair `curl -s` with `jq .` to pretty-print JSON API responses in color right in your terminal!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
