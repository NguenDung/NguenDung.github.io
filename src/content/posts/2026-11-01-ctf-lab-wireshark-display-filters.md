---
title: "CTF Field Lab — Wireshark & tshark Display Filters Cheat Sheet"
description: "Practical network forensics field guide: high-signal Wireshark & tshark filters for HTTP, DNS, TLS SNI, TCP stream reconstruction, and object carving."
pubDate: "2025-11-15"
slug: "ctf-lab-wireshark-display-filters"
category: "Forensics"
series: "ctf-labs"
seriesOrder: 1
difficulty: "Beginner"
tags: ["ctf-labs", "forensics", "wireshark", "networking", "threat-hunting"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 4
---

# CTF Field Lab — Wireshark & tshark Display Filters Cheat Sheet

Halloo **SuiiKawaii** dessu!! Whenever a CTF drops a 50 MB `.pcapng`, random scrolling wastes 20 minutes. Here is my crisp **Wireshark & tshark triage filter sheet**!

![Suisei](/assets/images/automation/sui.gif)

## Task

Build a repeatable 60-second PCAP inspection workflow for both Wireshark GUI and headless `tshark` CLI.

---

## A little bit of Theory

- Separate **capture filters** (BPF syntax like `tcp port 80`) from **display filters** (`http.request.method == "POST"`).
- Always start with protocol hierarchy (`-z io,phs`) and conversations (`-z conv,tcp`) before inspecting individual frames.

---

## Solution

```bash
# 1. Protocol summary & TCP conversations
tshark -r capture.pcapng -q -z io,phs
tshark -r capture.pcapng -q -z conv,tcp

# 2. Extract HTTP URLs, DNS queries, and TLS SNI hostnames
tshark -r capture.pcapng -Y "http.request" -T fields -e http.host -e http.request.uri
tshark -r capture.pcapng -Y "dns.qry.name" -T fields -e dns.qry.name | sort -u
tshark -r capture.pcapng -Y "tls.handshake.extensions_server_name" -T fields -e tls.handshake.extensions_server_name

# 3. Export all HTTP / SMB / TFTP objects
tshark -r capture.pcapng --export-objects http,./http_objs
```

---

## Troubleshooting & Defense

- In Wireshark GUI, `frame contains "flag"` or `tcp.stream eq 0` are your fastest shortcuts.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
