---
title: "picoCTF 2023 — PcapPoisoning"
description: "Network forensics walkthrough for picoCTF 2023 PcapPoisoning: locating a hidden flag inside a noisy PCAP capture using tshark display filters."
pubDate: "2026-05-18"
slug: "picoctf-2023-pcappoisoning"
category: "Forensics"
series: "picoctf"
seriesOrder: 17
difficulty: "Beginner"
tags: ["picoctf", "forensics", "wireshark", "networking"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! Network packet captures love hiding one tiny needle inside a mountain of retransmissions, keepalives, and decoy traffic. In **picoCTF 2023 — PcapPoisoning**, we slice straight through `trace.pcap` using `tshark` protocol statistics, byte-level display filters, and stream reassembly.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## Challenge Context

The challenge gives us a single packet capture (`trace.pcap`) packed with simulated background noise—DNS lookups, TCP handshakes, HTTP chatter, and decoy payloads designed to waste time if you scroll frame by frame in Wireshark.

Instead of reading packets sequentially, a disciplined forensics workflow answers three questions first:
1. What protocols and conversation counts dominate the capture?
2. Which frames carry printable ASCII or the expected `picoCTF{` marker?
3. Does the matching payload sit inside one self-contained packet or span a fragmented TCP stream?

---

## Initial Recon & Capture Triage

Before running any keyword search, inspect the capture metadata and protocol hierarchy with `capinfos` and `tshark`. This establishes packet count, encapsulation type, capture duration, and protocol mix in under a second.

```bash
$ capinfos -c -s -u trace.pcap
File name:           trace.pcap
Number of packets:   1462
File size:           184 kB
Capture duration:    42.19 seconds

$ tshark -r trace.pcap -q -z io,phs
Protocol Hierarchy Statistics
Filter: <no filter>
eth                                      frames:1462 bytes:184320
  ip                                     frames:1440 bytes:182812
    tcp                                  frames:1180 bytes:151040
      http                               frames:64   bytes:29440
      ftp                                frames:18   bytes:1620
    udp                                  frames:260  bytes:31772
      dns                                frames:220  bytes:19800
```

Seeing `ftp`, `http`, and plain `tcp` streams immediately tells us cleartext application data is present. Even better, `tshark -q -z conv,tcp` lets us spot outlier conversations by byte volume or unusual destination ports before touching the GUI.

---

## Why Noise Defeats Naive Inspection

Many beginners run `strings trace.pcap | grep picoCTF` and stop there. While `strings` sometimes gets lucky on single-packet ASCII captures, relying on it blindly breaks in three common scenarios:
- **TCP segmentation or IP fragmentation:** A flag split across two TCP segments will not appear contiguously in raw `strings` output because packet headers sit between payload slices.
- **Decoy "poison" packets:** Challenges named *PcapPoisoning* often inject fake strings, partial headers, or misleading HTTP User-Agents to trap regex one-liners.
- **Encoded or compressed transfers:** Base64, gzip-compressed HTTP responses, or UTF-16 payloads never match literal ASCII `grep` without protocol decoding first.

Using Wireshark/tshark **display filters** preserves packet context—source IP, destination port, stream index, and protocol dissection—so you can validate whether a match belongs to a real conversation or a crafted decoy.

---

## Surgical Extraction with tshark and Python

First, query `tshark` with `frame contains "picoCTF"` to list every candidate frame alongside its 5-tuple and summary info, then reconstruct the matching TCP stream cleanly:

```bash
$ tshark -r trace.pcap -Y 'frame contains "picoCTF"' \
  -T fields -e frame.number -e tcp.stream -e ip.src -e ip.dst -e _ws.col.Info
914     42      10.0.2.15       192.168.50.12   FTP 82 Request: PASS ...

$ tshark -r trace.pcap -q -z follow,tcp,ascii,42
===================================================================
Follow: tcp,ascii
Filter: tcp.stream eq 42
Node 0: 10.0.2.15:49812
Node 1: 192.168.50.12:21
220 (vsFTPd 3.0.5)
35 USER ctf_player
USER ctf_player
331 Please specify the password.
PASS picoCTF{<reconstructed_stream_flag>}
230 Login successful.
===================================================================
```

When a capture splits markers or uses simple encoding across multiple frames, a small Python script using `scapy` inspects raw TCP/UDP payloads directly without relying on flat file offsets:

```python
from scapy.all import rdpcap, TCP, UDP, Raw

packets = rdpcap("trace.pcap")
for idx, pkt in enumerate(packets, start=1):
    if Raw not in pkt:
        continue
    payload = pkt[Raw].load
    if b"picoCTF" in payload or b"cGljb0NURg" in payload:  # ASCII or Base64 prefix
        proto = "TCP" if TCP in pkt else "UDP" if UDP in pkt else "OTHER"
        print(f"[frame {idx:04d} | {proto}] len={len(payload)} preview={payload[:96]!r}")
```

In the Wireshark GUI, the equivalent workflow is pressing `Ctrl + F`, switching the search mode from **Display filter** to **String**, selecting **Packet bytes** (not just Packet list), and searching for `picoCTF`—then right-clicking the hit and choosing **Follow -> TCP Stream**. If your target sits inside an HTTP response body, add `-Y 'http.file_data contains "picoCTF"'` or export objects via **File -> Export Objects -> HTTP**.

---

## Forensics Lessons & Capture Hygiene

PcapPoisoning reinforces a timeless defensive lesson: **unencrypted protocols leak credentials and artifacts wholesale**—whether FTP `PASS` commands, HTTP Basic auth headers, or internal API tokens. Whenever you share PCAPs for incident response or bug reports, strip sensitive payloads with `editcap` or truncated snaplengths rather than distributing raw captures, and enforce TLS 1.3 or SSH everywhere cleartext services still linger.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
