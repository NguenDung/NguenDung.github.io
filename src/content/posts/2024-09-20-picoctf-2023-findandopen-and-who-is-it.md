---
title: "picoCTF (2023) — FindAndOpen & Who Is It (Email & PCAP Forensics)"
description: "Combining Wireshark Ethernet/ICMP payload inspection in FindAndOpen with WHOIS/email header attribution in Who Is It."
pubDate: "2024-09-20"
slug: "picoctf-2023-findandopen-and-who-is-it"
category: "Forensics"
series: "picoctf"
seriesOrder: 72
difficulty: "Beginner"
tags: ["picoctf", "forensics", "wireshark", "recon", "encoding"]
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **FindAndOpen** and **Who Is It** practice two everyday SOC analyst habits: pulling covert strings out of packet captures and tracing sender IP attribution from raw `.eml` headers.

![Suisei Focus](/assets/images/picoctf/suisei-8.gif)

## 1. FindAndOpen — PCAP Password → Encrypted ZIP
Inspecting the provided `.pcap` in Wireshark reveals Base64-encoded strings embedded inside Ethernet/ICMP frames. Decoding them gives the passphrase for `flag.zip` (`unzip -P <pass> flag.zip`).

## 2. Who Is It — Email Header Attribution
Inspect the `Received:` headers in `email-export.eml` to find the originating sender IP, then query WHOIS cleanly:
```bash
grep -i "^Received:" email-export.eml
whois 173.249.33.206 | grep -iE "person|org-name|role"
```
That returns the exact registered owner name needed to wrap inside `picoCTF{...}`!

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
