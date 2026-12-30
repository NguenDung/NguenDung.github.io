---
title: "picoCTF — Torrent Analyze: BitTorrent Handshakes & Info-Hashes in PCAP"
description: "Filtering BitTorrent peer wire traffic in Wireshark to inspect DHT queries, handshake info_hash values, and peer metadata cleanly."
pubDate: "2023-03-24"
slug: "picoctf-2022-torrent-analyze"
category: "Forensics"
series: "picoctf"
seriesOrder: 80
difficulty: "Intermediate"
tags: ["picoctf", "forensics", "wireshark", "networking", "ctf"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **picoCTF — Torrent Analyze: BitTorrent Handshakes & Info-Hashes in PCAP**, breaking down **BitTorrent protocol dissection and SHA-1 info_hash extraction in Wireshark** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## 1. Overview & Technical Context

Filtering BitTorrent peer wire traffic in Wireshark to inspect DHT queries, handshake info_hash values, and peer metadata cleanly.

### Root Cause & Security Principle
Even when peer traffic uses custom ports, enabling the BitTorrent/BT-DHT protocol dissectors in Wireshark surfaces handshake hashes immediately.

| Field | Detail |
|---|---|
| **Core Focus** | BitTorrent protocol dissection and SHA-1 info_hash extraction in Wireshark |
| **Difficulty** | Intermediate |
| **Tags** | `#picoctf` · `#forensics` · `#wireshark` · `#networking` · `#ctf` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```bash
# Extract BitTorrent handshake info_hash fields using tshark
tshark -r torrent.pcap -Y "bittorrent.info_hash" -T fields -e bittorrent.info_hash | sort -u
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Use Wireshark "Decode As" or enable BT-DHT dissectors when ports are non-standard.
- **Action:** Inspect bittorrent.info_hash and DNS/tracker queries to identify transferred metadata.
- **Action:** Keep egress firewall rules tight on corporate subnets to detect unauthorized P2P traffic.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/homelab/Suiw.gif)
