---
title: "picoCTF 2022 — Packets Primer"
description: "Network forensics walkthrough for picoCTF 2022 Packets Primer: inspecting a PCAP traffic capture with Wireshark and tshark to reconstruct a TCP stream."
pubDate: "2025-12-01"
slug: "picoctf-2022-packets-primer"
category: "Forensics"
series: "picoctf"
seriesOrder: 13
difficulty: "Beginner"
tags: ["picoctf", "forensics", "networking", "bash-cli", "ctf", "wireshark", "threat-hunting"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — Packets Primer

Halloo **SuiiKawaii** dessu!! Let's add some **Network Forensics** to our notebook with **picoCTF 2022 — Packets Primer** — your fast-track intro to Wireshark and `tshark` PCAP triage!

![Suisei Packets](/assets/images/automation/sui.gif)

## Task

> *"Download the packet capture file and use packet analysis software to find the flag."*

You download a compact network capture file: **`network-dump.flag.pcap`**.

---

## A little bit of Theory

A **PCAP (Packet Capture)** file records raw network frames captured off the wire (Ethernet → IP → TCP/UDP → Application payload).

When triaging any CTF `.pcap` file:
1. Check protocol hierarchy (`tshark -r file.pcap -q -z io,phs`) to see which protocols exist (HTTP, TCP, DNS, ICMP, FTP…).
2. Reassemble **TCP streams** (`Follow → TCP Stream` in Wireshark, or `tshark -q -z follow,tcp,ascii,0`) so fragmented packet payloads become readable conversations!

---

## Solution

### Option A — Wireshark GUI (Classic Workflow)
1. Open `network-dump.flag.pcap` in **Wireshark**.
2. Notice the small TCP conversation (look for packet #4 carrying TCP data `[PSH, ACK]`).
3. Right-click that packet → **`Follow` → `TCP Stream`**.
4. The stream dialog prints the spaced-out flag:
   ```text
   p i c o C T F { p 4 c k 3 7 _ 5 h 4 r k _ ... }
   ```
5. Remove the spaces to get the final flag!

### Option B — Instant CLI with `tshark` or `strings`

In a terminal / WSL workflow, `tshark` reconstructs stream `0` in under a second:

```bash
tshark -r network-dump.flag.pcap -q -z follow,tcp,ascii,0
```

Or clean up the spaces automatically:

```bash
tshark -r network-dump.flag.pcap -q -z follow,tcp,ascii,0 \
  | grep -E "p i c o" \
  | tr -d ' '
# picoCTF{p4ck37_5h4rk_...}
```

---

## Troubleshooting & Defense

- **Don't have Wireshark/tshark installed?** For unencrypted single-packet captures like this warm-up, even `strings network-dump.flag.pcap | grep "p i c o" | tr -d ' '` works immediately!
- **Real-world Lesson:** Unencrypted protocols (plain TCP, HTTP, Telnet, FTP) expose every payload byte to anyone on the network path. Always enforce **TLS 1.3** or **SSH** for data in transit.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
