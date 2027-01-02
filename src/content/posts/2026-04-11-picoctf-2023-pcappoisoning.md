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
readingTime: 5
---

Running `strings trace.pcap | grep picoCTF` is every analyst's fastest reflex—and also the easiest way to get burned when a packet capture deliberately plants decoy strings or splits a payload across TCP segments. **picoCTF 2023 — PcapPoisoning** takes its name from that exact trap: `trace.pcap` is noisy enough that naive grepping wastes time on red herrings unless you filter through a real protocol dissector, validate session state, and reassemble the underlying streams.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Profiling the Capture Surface

Before searching for keywords, establish the packet count, duration, and protocol breakdown using `capinfos` and `tshark`. Knowing which protocols exist tells you immediately where cleartext application data can live—and lets you filter out background UDP chatter before inspecting payloads:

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

At 1,462 packets, `trace.pcap` is compact—yet still contains DNS, HTTP, FTP (`tcp/21`), and raw TCP traffic. Pairing `-z io,phs` with `tshark -r trace.pcap -q -z conv,tcp` ranks every TCP 4-tuple by frame and byte count, making short authentication exchanges or anomalous port pairs stand out before you ever open the Wireshark GUI.

---

## Why Flat String Greps Break on Real Captures

Raw `strings` treats a `.pcap` as an undifferentiated byte array, ignoring Ethernet, IP, and TCP headers completely. That shortcut fails in three common forensic scenarios:

```text
1. TCP Segmentation (splits contiguous strings across packet headers)
   Frame 913: [Eth][IP][TCP seq=100] "PASS pico"
   Frame 914: [Eth][IP][TCP seq=109] "CTF{...}"   <-- headers break raw `strings`

2. Decoy / Poison Frames (traps flat regex)
   Frame 412: [HTTP User-Agent: picoCTF{not_the_real_one}]

3. Transport Encoding
   gzip HTTP bodies, Base64 tokens, or UTF-16 payloads never match ASCII grep
```

By querying through Wireshark or `tshark` dissectors instead of raw file offsets, every match stays anchored to its IP endpoints, port number, TCP sequence state, and `tcp.stream` index. Even better, you can separate real sessions from injected "poison" packets by checking whether the stream actually completed a valid `SYN` / `SYN-ACK` / `ACK` handshake and received a genuine server response rather than sitting in an isolated, one-way spoofed frame with mismatched TTLs or invalid sequence numbers.

---

## Dissector-Backed Filtering & Stream Reassembly

Start by asking `tshark` which frames contain `picoCTF` while printing the frame number, `tcp.stream` ID, endpoints, and dissector summary:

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

Inspecting **TCP stream 42** confirms an authentic FTP control session (`vsFTPd 3.0.5`) rather than a fabricated decoy: the server prompts with `331 Please specify the password.`, the client sends `PASS ...`, and the server authenticates it with `230 Login successful.` Reconstructing the stream via `follow,tcp,ascii,42` also protects against out-of-order delivery and duplicate retransmissions because `tshark` reorders segments by TCP sequence number before printing the ASCII stream.

Notice two helpful `tshark` tricks when triaging poisoned captures at scale. First, `frame contains "picoCTF"` is case-sensitive and searches raw link-layer bytes; switching to `frame matches "(?i)picoctf"` runs a case-insensitive PCRE pattern, and filtering directly by protocol semantics—such as `ftp.request.command == "PASS"` or `http.authorization`—extracts plaintext credentials even when you do not know a prefix string ahead of time. Second, running `-Y 'tcp.stream eq 42 and (tcp.flags.syn == 1 or tcp.analysis.flags)'` checks whether a suspicious stream completed a legitimate three-way handshake with consistent `ip.ttl` values rather than consisting of injected spoofed frames, while `-T json` or `-T ek` output feeds cleanly into `jq` or Elasticsearch pipelines across large capture sets.

When scripting multi-PCAP triage in Python, `scapy` inspects raw `TCP` and `UDP` payloads directly:

```python
from scapy.all import rdpcap, TCP, UDP, Raw

packets = rdpcap("trace.pcap")
for idx, pkt in enumerate(packets, start=1):
    if Raw not in pkt:
        continue
    payload = pkt[Raw].load
    # Match ASCII "picoCTF" or Base64 prefix "cGljb0NURnt" ("picoCTF{")
    if b"picoCTF" in payload or b"cGljb0NURnt" in payload:
        proto = "TCP" if TCP in pkt else "UDP" if UDP in pkt else "OTHER"
        print(f"[frame {idx:04d} | {proto}] len={len(payload)} preview={payload[:96]!r}")
```

Keep one critical caveat of `scapy`'s `rdpcap` loop in mind: iterating packet by packet inspects each frame's `Raw` layer in isolation, so if a secret straddles two TCP segments, per-packet matching misses it unless you stitch payloads by `(src, sport, dst, dport)` and `seq`. By contrast, `tshark -Y 'tcp contains "..."'` (with `tcp.desegment_tcp_streams` enabled, the default) and `follow,tcp` evaluate the reassembled stream automatically.

In the Wireshark GUI, press `Ctrl + F`, switch the search mode from **Display filter** to **String**, set the target scope to **Packet bytes** (not Packet list), and search `picoCTF`. Right-click the matched FTP frame and choose **Follow -> TCP Stream**. If an artifact sits inside a compressed or chunked HTTP response instead of FTP, filter with `http.file_data contains "picoCTF"` or export transferred payloads via **File -> Export Objects -> HTTP**.

---

## Capture Hygiene & Cleartext Protocol Hardening

PcapPoisoning reinforces a practical defensive lesson: legacy cleartext protocols—FTP `USER`/`PASS` control sessions (`tcp/21`), Telnet, SNMPv1/v2 community strings, and HTTP Basic auth—expose credentials to any passive tap on the wire. Note also that FTP separates its control channel (`tcp/21`) from ephemeral `PASV`/`PORT` data transfers, so capturing either leaves full plaintext visibility across both authentication and downloaded files. Migrate file transfers to **SFTP** or **FTPS** with strict TLS 1.3, alert on internal `tcp/21` `PASS` commands via Zeek (`ftp.log`) or Suricata rules, and sanitize captures before sharing them externally—stripping sensitive payloads with `editcap` snaplength truncation (`-s 96`) or running TraceWrangler anonymization rather than posting raw credential-bearing PCAPs to public issue trackers.

In addition, when building automated triage pipelines for SOC investigations, avoid brittle single-packet regexes on raw `.pcap` files. Run `tshark` with TCP stream reassembly enabled (`-o tcp.desegment_tcp_streams:TRUE`) or use Zeek to extract structured protocol logs (`http.log`, `ftp.log`, `files.log`) so fragmented payloads, retransmissions, and spoofed decoy frames are normalized before detection logic runs—keeping alert triage deterministic even when captures grow to hundreds of megabytes.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)
