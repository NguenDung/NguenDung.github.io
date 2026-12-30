---
title: "Network Protocol Analysis & Wireshark Mastery for CTF & Blue Team"
description: "A practical packet-analysis handbook covering TCP handshakes, display filters, tshark CLI triage, HTTP/DNS artifact carving, and spotting anomalous beacons in PCAP files."
pubDate: "2026-09-09"
slug: "network-protocol-analysis-wireshark-playbook"
category: "Playbooks"
difficulty: "Beginner"
tags: ["playbook", "wireshark", "networking", "forensics", "blue-team", "threat-hunting"]
featured: false
comments: true
readingTime: 10
---

Hello again — **SuiiKawaii** here! 👋✨ Opening a 50,000-packet `.pcapng` file without a triage workflow feels overwhelming fast. With a handful of **Wireshark display filters** and **`tshark` one-liners**, you can cut through the noise in under 2 minutes — whether hunting CTF flags or investigating suspicious C2 traffic.

![Suisei Focus](/assets/images/picoctf/suisei-3.gif)

---

## 🎬 Reference Talks: TCP Internals & Wireshark Analysis

<div class="embed-16x9">
  <iframe src="https://www.youtube.com/embed/rmFX1V49K8U"
          title="How TCP Really Works — David Bombal"
          allowfullscreen loading="lazy"></iframe>
</div>

<div class="embed-16x9">
  <iframe src="https://www.youtube.com/embed/sxaHtjJfAzg"
          title="Wireshark Packet Analysis Course — David Bombal"
          allowfullscreen loading="lazy"></iframe>
</div>

---

## 1. The 60-Second PCAP Triage Routine

Before scrolling packet-by-packet, run these three `tshark` summary commands:

```bash
# 1. Protocol hierarchy — what protocols even exist in this capture?
tshark -r capture.pcapng -q -z io,phs

# 2. Top conversations — who talked to whom, and how many bytes moved?
tshark -r capture.pcapng -q -z conv,tcp

# 3. Extract HTTP requests & DNS queries immediately
tshark -r capture.pcapng -Y "http.request" -T fields -e ip.src -e http.host -e http.request.uri
tshark -r capture.pcapng -Y "dns.qry.name" -T fields -e dns.qry.name | sort -u
```

---

## 2. Essential Wireshark Display Filters

| Goal | Filter Expression |
|---|---|
| **HTTP POST submissions / logins** | `http.request.method == "POST"` |
| **Inspect TLS server names (SNI)** | `tls.handshake.extensions_server_name` |
| **Spot SYN port scans** | `tcp.flags.syn == 1 && tcp.flags.ack == 0` |
| **Hunt cleartext creds / keywords** | `tcp contains "flag" || http contains "Authorization"` |
| **Isolate ICMP / DNS tunneling** | `(icmp && data.len > 64) || (dns && frame.len > 140)` |
| **Carve transferred HTTP files** | `File → Export Objects → HTTP` (or `tshark --export-objects http,./out`) |

---

## 3. Decrypting TLS Traffic in Your Own Lab

When auditing your own browser or Python client locally, set `SSLKEYLOGFILE=~/tls-keys.log`, point Wireshark to it under `Preferences → Protocols → TLS → (Pre)-Master-Secret log filename`, and inspect HTTP/2 frames cleanly without breaking certificate verification!

---

### Thanks for reading!

Always start with **Protocol Hierarchy → Conversations → Follow Stream / Export Objects** — you'll find the signal before anyone else finishes scrolling.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
