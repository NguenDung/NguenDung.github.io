---
title: "picoCTF (2022) — Eavesdrop (PCAP Stream & OpenSSL Decryption)"
description: "Reconstructing an unencrypted chat conversation and binary file transfer from a PCAP capture, then decrypting the carved payload with OpenSSL."
pubDate: "2024-07-15"
slug: "picoctf-2022-eavesdrop"
category: "Forensics"
series: "picoctf"
seriesOrder: 71
difficulty: "Beginner"
tags: ["picoctf", "forensics", "wireshark", "networking", "crypto"]
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Eavesdrop** gives you a single `capture.flag.pcap` — a classic lesson on why transferring secrets and decryption commands over unencrypted TCP leaks everything.

![Suisei Sparkle](/assets/images/picoctf/suisei-7.gif)

## Step-by-Step PCAP Extraction
1. Open the capture in Wireshark and **Follow → TCP Stream** on Stream `0`: two users discuss transferring an encrypted file on port `9002` and literally paste the exact OpenSSL command (`openssl des3 -d -salt -in file.des3 -out file.txt -k supersecretpassword123`)!
2. Follow TCP Stream `2` (port `9002`), switch **Show data as → Raw**, and save it as `file.des3` (notice the `Salted__` magic header!).
3. Decrypt cleanly in the terminal:
   ```bash
   openssl des3 -d -salt -in file.des3 -out file.txt -k supersecretpassword123
   cat file.txt
   ```

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
