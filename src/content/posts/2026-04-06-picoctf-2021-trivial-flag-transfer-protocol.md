---
title: "picoCTF 2021 — Trivial Flag Transfer Protocol"
description: "Multi-stage PCAP & stego walkthrough for picoCTF 2021 TFTP: exporting TFTP files in Wireshark, decoding ROT13 instructions, and extracting via steghide."
pubDate: "2026-03-08"
slug: "picoctf-2021-trivial-flag-transfer-protocol"
category: "Forensics"
series: "picoctf"
seriesOrder: 26
difficulty: "Intermediate"
tags: ["picoctf", "forensics", "wireshark", "steganography", "classical-cipher"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2021 — Trivial Flag Transfer Protocol

Halloo **SuiiKawaii** dessu!! This one chains PCAP object carving, ROT13, Debian package inspection, and `steghide`! Welcome to **picoCTF 2021 — Trivial Flag Transfer Protocol**.

![Suisei](/assets/images/picoctf/suisei-6.gif)

## Task

You are given `tftp.pcapng` containing a series of UDP TFTP file transfers (`instructions.txt`, `plan`, `program.deb`, and three `.bmp` images).

---

## A little bit of Theory

- **TFTP (UDP port 69)** transfers files in cleartext blocks with zero authentication.
- Wireshark (`File → Export Objects → TFTP`) or `tshark --export-objects tftp,./out` reconstructs every transferred file automatically.

---

## Solution

### 1. Export all TFTP objects

```bash
mkdir tftp_out
tshark -r tftp.pcapng --export-objects tftp,tftp_out
ls -la tftp_out
```

### 2. Decode `instructions.txt` and `plan` (ROT13)

```bash
cat tftp_out/instructions.txt | tr "A-Za-z" "N-ZA-Mn-za-m"
cat tftp_out/plan | tr "A-Za-z" "N-ZA-Mn-za-m"
# Reveals passphrase "DUEDILIGENCE" and hints at steghide!
```

### 3. Extract the hidden flag from `picture3.bmp`

```bash
steghide extract -sf tftp_out/picture3.bmp -p DUEDILIGENCE
cat flag.txt
```

---

## Troubleshooting & Defense

- Always inspect `program.deb` with `dpkg-deb -I program.deb` instead of installing unknown `.deb` packages blindly — here it simply identifies `steghide`.
- TFTP lacks encryption and authentication, so never use it to move sensitive configs over untrusted networks.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
