---
title: "CTF Field Lab — Wireshark & tshark Display Filters Cheat Sheet"
description: "Practical network forensics field guide: high-signal Wireshark & tshark filters for HTTP, DNS, TLS SNI, TCP stream reconstruction, and object carving."
pubDate: "2026-01-04"
slug: "ctf-lab-wireshark-display-filters"
category: "Forensics"
series: "ctf-labs"
seriesOrder: 1
difficulty: "Beginner"
tags: ["ctf-labs", "forensics", "wireshark", "networking", "threat-hunting"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 5
---

Halloo **SuiiKawaii** dessu!! Opening a 100 MB `.pcapng` in the Wireshark GUI and scrolling frame by frame is the fastest way to burn half your CTF clock. Pairing high-signal display filters with headless `tshark` pipelines lets you map protocols, follow streams, and carve transferred payloads in under a minute.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## First-Minute PCAP Triage Strategy

Before writing a single filter, separate **capture filters** (libpcap BPF syntax such as `tcp port 443 and host 10.10.1.5`, evaluated during live sniffing) from **display filters** (Wireshark's rich protocol-dissector engine such as `http.request.method == "POST"`). Capture filters only see raw link/IP/transport offsets; display filters understand application fields, reassembled streams, and decrypted TLS records.

Start every offline triage with file metadata, protocol hierarchy, and endpoint conversations so you know which protocols actually exist in the capture.

```bash
# 1. File stats: packet count, duration, and capture comments
capinfos -M capture.pcapng

# 2. Protocol hierarchy & active TCP conversations
tshark -r capture.pcapng -q -z io,phs
tshark -r capture.pcapng -q -z conv,tcp

# Example output snippet:
# ===================================================================
# Protocol Hierarchy Statistics
# Filter:
# eth                                      frames:14820 bytes:11940312
#   ip                                     frames:14790 bytes:11938110
#     tcp                                  frames:12410 bytes:11602400
#       http                               frames:312   bytes:482190
#       tls                                frames:1940  bytes:2810440
#     udp                                  frames:2380  bytes:335710
#       dns                                frames:410   bytes:49210
# ===================================================================
```

In 5 seconds, `io,phs` tells you whether you are dealing with cleartext HTTP, TLS-encrypted traffic, DNS exfiltration, or unusual TCP ports.

---

## High-Signal Protocol Display Filters

Use these filters directly in the Wireshark filter bar or pass them to `tshark -Y "..."`:

| Goal | Display Filter | Why It Works |
|---|---|---|
| Strip background chatter | `!(arp or mdns or ssdp or nbns or llmnr)` | Removes LAN broadcast noise immediately |
| HTTP state-changing requests | `http.request.method in {"POST" "PUT" "PATCH"}` | Surfaces form logins, uploads, and API calls |
| Suspicious HTTP responses | `http.response.code >= 400 \|\| http.content_type contains "zip"` | Catches auth failures, 404 probes, and archive downloads |
| DNS queries (excluding noise) | `dns.flags.response == 0 && !(dns.qry.name matches "\\.local$")` | Isolates outbound lookups from mDNS clutter |
| TLS ClientHello SNI & JA3/ALPN | `tls.handshake.type == 1` | Reveals target hostnames even when payloads are encrypted |
| TCP errors & resets | `tcp.analysis.flags && !tcp.analysis.window_update` | Highlights retransmissions, RSTs, and blocked scans |
| Raw byte/string hunt | `frame contains "picoCTF"` or `tcp.payload matches "(?i)secret"` | Fast signature sweep across unencrypted payloads |

Remember the operator distinction: `contains` checks a case-sensitive literal substring (`frame contains "flag"`), whereas `matches` evaluates a PCRE regular expression (`http.request.uri matches "(?i)admin|backup"`).

---

## Extracting Metadata, Streams & Encrypted Traffic

When a capture contains hundreds of frames, `tshark` turns packet trees into clean line-oriented logs you can pipe into `sort`, `uniq`, or `awk`. If the challenge provides an `SSLKEYLOGFILE` (from Chrome, Firefox, or `openssl` TLS 1.2/1.3 sessions), pass `-o tls.keylog_file:...` to decrypt HTTPS right inside `tshark`.

```bash
# Extract HTTP methods, hosts, URIs, and user agents
tshark -r capture.pcapng -Y "http.request" \
  -T fields -e frame.number -e http.request.method -e http.host -e http.request.uri -e http.user_agent

# Carve every file transferred over HTTP, SMB, or TFTP into a clean folder
mkdir -p ./carved_http
tshark -r capture.pcapng --export-objects http,./carved_http

# Reconstruct TCP stream 4 as ASCII (switch 'ascii' to 'raw' for binary files)
tshark -r capture.pcapng -q -z follow,tcp,ascii,4

# Decrypt TLS using a provided keylog file and inspect inner HTTP/2 or HTTP/1.1
tshark -r tls_capture.pcapng -o "tls.keylog_file:./sslkeys.log" -Y "http or http2" \
  -T fields -e frame.number -e http2.headers.method -e http2.headers.path
```

For binary transfers inside a raw TCP socket (like a netcat file transfer), export `-z follow,tcp,raw,4`, strip the header banner, and convert hex lines with `xxd -r -p` rather than copying ASCII text from the GUI.

---

## Spotting Covert Channels & Anomalies

Blue-team forensics captures frequently hide data inside benign-looking protocols:

```bash
# 1. Spot abnormally long DNS subdomain labels (common in DNS tunneling / hex exfiltration)
tshark -r capture.pcapng -Y "dns.flags.response == 0" -T fields -e dns.qry.name \
  | awk 'length($0) > 45 {print length($0), $0}' | sort -rn | head -n 10
# Example output:
# 74 666c61677b646e735f74756e6e656c5f3130317d.exfil.lab.internal

# 2. Inspect non-standard ICMP echo payloads (standard Linux ping is 56/64 bytes)
tshark -r capture.pcapng -Y "icmp.type == 8 && data.len > 48" \
  -T fields -e frame.number -e ip.src -e data.data
```

In DNS tunneling labs, pay special attention to `dns.qry.type == 16` (`TXT` records) and `NULL`/`CNAME` responses—servers often return commands or staged payloads inside `TXT` strings while clients exfiltrate hex- or base32-encoded chunks in query subdomains. Checking response timing and packet intervals with `-T fields -e frame.time_relative -e dns.txt` quickly exposes automated beaconing cadences:

```bash
# Inspect DNS TXT response strings alongside relative timestamps
tshark -r capture.pcapng -Y "dns.txt" \
  -T fields -e frame.time_relative -e ip.src -e dns.qry.name -e dns.txt
```

---

## Packet Visibility & Defensive Hygiene

- **Encrypt internal transport:** Cleartext HTTP, FTP, Telnet, and unauthenticated Redis/MQTT expose credentials and session tokens passively to anyone on the span port; enforce TLS 1.3 with strict certificate validation.
- **Protect session keylogs:** Never leave `SSLKEYLOGFILE` enabled on production endpoints or CI runners—anyone with those ephemeral secrets can retroactively decrypt recorded TLS 1.3 Forward Secrecy sessions.
- **Monitor egress anomalies:** Alert on spikes in NXDOMAIN responses, unusually long DNS labels, and ICMP echo requests carrying non-standard payload sizes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/advice/suihi.gif)
