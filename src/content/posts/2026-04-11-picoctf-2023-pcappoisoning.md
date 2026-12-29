---
title: "picoCTF 2023 — PcapPoisoning"
description: "Network forensics walkthrough for picoCTF 2023 PcapPoisoning: locating a hidden flag inside a noisy PCAP capture using tshark display filters."
pubDate: "2026-04-17"
slug: "picoctf-2023-pcappoisoning"
category: "Forensics"
series: "picoctf"
seriesOrder: 31
difficulty: "Beginner"
tags: ["picoctf", "forensics", "wireshark", "networking"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2023 — PcapPoisoning

Halloo **SuiiKawaii** dessu!! Another fast network-capture hunt: **picoCTF 2023 — PcapPoisoning** tests how cleanly you filter signal out of noisy traffic!

![Suisei](/assets/images/linux/suimaid.gif)

## Task

Download `trace.pcap` and extract the flag hidden among dozens of decoy packets.

---

## A little bit of Theory

- In Wireshark, the `frame contains "picoCTF"` display filter scans raw packet payloads across every protocol at once.
- On the CLI, `tshark -Y 'frame contains "picoCTF"'` pinpoints the exact frame number in under a second.

---

## Solution

### 1. Filter matching packets with `tshark`

```bash
tshark -r trace.pcap -Y 'frame contains "picoCTF"' -V | grep -A 5 -i "picoCTF"
```

### 2. Or inspect the raw stream quickly

```bash
strings trace.pcap | grep -oE "picoCTF\{[^}]+\}"
```

---

## Troubleshooting & Defense

- In Wireshark GUI, press `Ctrl + F`, switch search type to **String** + **Packet bytes**, and search `picoCTF` to jump straight to the matching frame.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
