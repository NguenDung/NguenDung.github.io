---
title: "picoCTF 2021 — Wireshark Doo Dooo Do Doo"
description: "Network forensics walkthrough for picoCTF 2021 Wireshark Doo Dooo Do Doo: filtering HTTP traffic in a PCAP capture and decoding ROT13."
pubDate: "2026-03-01"
slug: "picoctf-2021-wireshark-doo-dooo-do-doo"
category: "Forensics"
series: "picoctf"
seriesOrder: 25
difficulty: "Beginner"
tags: ["picoctf", "forensics", "wireshark", "networking", "classical-cipher"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2021 — Wireshark Doo Dooo Do Doo

Halloo **SuiiKawaii** dessu!! Ready for more Wireshark PCAP hunting? Let us break down **picoCTF 2021 — Wireshark Doo Dooo Do Doo**!

![Suisei](/assets/images/picoctf/suisei-5.gif)

## Task

You download `shark1.pcapng` and must sift through noisy network traffic to find the flag.

---

## A little bit of Theory

- In noisy captures, start by filtering `http` or checking `tshark -q -z io,phs` to isolate application-layer conversations.
- Many CTF flags transmitted over HTTP are lightly obfuscated with ROT13 (`cvpbPGS{...}` maps directly to `picoCTF{...}`).

---

## Solution

### 1. Filter HTTP responses in `tshark`

```bash
tshark -r shark1.pcapng -Y "http.response" -T fields -e tcp.stream
```

### 2. Follow TCP stream 5 and decode ROT13

```bash
tshark -r shark1.pcapng -q -z follow,tcp,ascii,5
# Gur synt vf cvpbPGS{...}

echo "cvpbPGS{...}" | tr "A-Za-z" "N-ZA-Mn-za-m"
```

---

## Troubleshooting & Defense

- In Wireshark GUI, filter `http.content_type contains "text"` then right-click → **Follow → HTTP Stream**.
- Recognizing `cvpbPGS{` as ROT13 for `picoCTF{` saves tons of time across CTFs!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
