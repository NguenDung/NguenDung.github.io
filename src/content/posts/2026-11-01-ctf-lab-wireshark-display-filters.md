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
readingTime: 6
---

Open a 100 MB `.pcapng` from an incident or CTF box in the Wireshark GUI and the screen immediately floods with tens of thousands of ARP broadcasts, mDNS chatter, and TLS keepalives. Worse, mixing up libpcap capture syntax with display-filter syntax—or writing `!=` against a tunneled packet—quietly drops the exact frames you were trying to isolate. Switching to high-signal display filters backed by headless `tshark` pipelines lets you map protocols, reassemble streams, and carve transferred payloads in under a minute.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## Two Engines, One Interface: BPF vs. Dissectors

Before typing your first filter, separate the two packet-filtering engines Wireshark exposes:

```text
[NIC / .pcapng] ─▶ libpcap BPF (capture filter) ─▶ Packet Bytes
                                                        │
                                                        ▼
                 Display Filter (-Y) ◀─ Protocol Dissectors (L2–L7, TCP reassembly, TLS keys)
```

- **Capture filters** (`tcp port 443 and host 10.10.1.5`) compile into BPF bytecode inside `dumpcap`/`libpcap`. They inspect raw link, IP, and transport offsets before packets hit disk, so they cannot read HTTP methods or decrypted TLS fields.
- **Display filters** (`http.request.method == "POST"`) run after Wireshark's dissectors parse the full protocol tree, reassemble multi-segment TCP streams, and apply any TLS session keys.

One display-filter trap catches even experienced analysts: **multi-value field negation**. A packet carrying GRE, IP-in-IP, or an ICMP Time Exceeded message embeds two IP headers, meaning `ip.src` exists twice on the same frame. Writing `ip.src != 10.0.0.5` evaluates true if *either* header differs from `10.0.0.5`, so the packet stays on screen. Always negate the equality test instead: `!(ip.src == 10.0.0.5)`.

---

## First-Minute PCAP Triage with capinfos and tshark

Start offline triage by checking capture metadata, protocol hierarchy, conversation volume, and dissector expert warnings so you know where the signal actually lives.

```bash
# 1. File stats: packet count, duration, encapsulation, and capture comments
capinfos -M capture.pcapng

# 2. Protocol hierarchy, active TCP conversations, and anomaly summary
tshark -r capture.pcapng -q -z io,phs
tshark -r capture.pcapng -q -z conv,tcp
tshark -r capture.pcapng -q -z expert

# Example io,phs output snippet:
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

In five seconds, `io,phs` tells you whether you are dealing with cleartext HTTP, TLS-encrypted traffic, DNS tunneling, or raw `data` payloads riding over a non-standard port. If a web service ran on port `9000` and Wireshark labeled those frames `data` instead of `http`, force the HTTP dissector with `tshark -r capture.pcapng -d tcp.port==9000,http` (or **Decode As...** in the GUI) before filtering on HTTP fields.

---

## High-Signal Protocol Display Filters

Use these expressions in the Wireshark filter bar or pass them to `tshark -Y "..."`:

| Goal | Display Filter | Why It Works |
|---|---|---|
| Strip LAN broadcast noise | `!(arp or mdns or ssdp or nbns or llmnr)` | Clears background discovery chatter immediately |
| HTTP state-changing requests | `http.request.method in {"POST" "PUT" "PATCH"}` | Surfaces form logins, uploads, and API mutations |
| Suspicious HTTP responses | `http.response.code >= 400 \|\| http.content_type contains "zip"` | Catches auth failures, scanning 404s, and archive drops |
| Outbound DNS queries | `dns.flags.response == 0 && !(dns.qry.name matches "\\.local$")` | Isolates real lookups from mDNS noise |
| TLS ClientHello SNI & ALPN | `tls.handshake.type == 1` | Exposes target hostnames (`tls.handshake.extensions_server_name`) inside encrypted flows |
| TCP errors & resets | `tcp.analysis.flags && !tcp.analysis.window_update` | Highlights retransmissions, RSTs, and blocked port scans |
| Magic bytes & regex sweeps | `tcp.payload[0:4] == 89:50:4e:47 \|\| frame matches "(?i)secret"` | Matches raw PNG headers or case-insensitive regex patterns |

Keep the operator rules straight: `contains` checks a literal byte sequence or case-sensitive substring (`frame contains "flag"`), `matches` runs a PCRE regular expression (`http.request.uri matches "(?i)admin|backup"`), and `[offset:length]` slices raw byte fields without exporting the stream first.

---

## Extracting Metadata, Streams, and Decrypted TLS

Once you locate interesting conversations, `tshark -T fields` turns nested packet trees into flat, tab-separated logs ready for `awk`, `sort`, and `uniq`. If a challenge or browser capture includes an `SSLKEYLOGFILE`, pass `-o tls.keylog_file:...` to decrypt TLS 1.2 and TLS 1.3 sessions without needing the server's private key (which cannot decrypt modern Ephemeral Diffie-Hellman cipher suites anyway).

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

Watch out for a common GUI mistake when carving binaries transferred over raw sockets (such as `nc`): copying text from **Follow TCP Stream -> ASCII** replaces non-printable bytes with dots and normalizes line endings, corrupting ELF headers and ZIP archives. Always export with `-z follow,tcp,raw,<stream_id>`, strip the header lines, and reconstruct the original bytes with `xxd -r -p`—or let `--export-objects` handle HTTP/SMB/IMF transfers automatically.

---

## Spotting Covert Channels and Beaconing

Blue-team forensics captures frequently hide command-and-control or exfiltration inside protocols that firewalls permit by default:

```bash
# 1. Spot abnormally long DNS subdomain labels (common in DNS tunneling / hex exfiltration)
tshark -r capture.pcapng -Y "dns.flags.response == 0" -T fields -e dns.qry.name \
  | awk 'length($0) > 45 {print length($0), $0}' | sort -rn | head -n 10
# Example output:
# 74 666c61677b646e735f74756e6e656c5f3130317d.exfil.lab.internal

# 2. Catch failed lookups and TXT/NULL C2 responses
tshark -r capture.pcapng -Y "dns.flags.rcode != 0 || dns.qry.type == 16" \
  -T fields -e frame.time_relative -e ip.src -e dns.qry.name -e dns.flags.rcode -e dns.txt

# 3. Inspect non-standard ICMP echo payloads (standard Linux ping is 56/64 bytes)
tshark -r capture.pcapng -Y "icmp.type == 8 && data.len > 48" \
  -T fields -e frame.number -e ip.src -e data.data
```

In DNS tunneling investigations, look at three signals together: long high-entropy subdomain labels (`dns.qry.name`), frequent `TXT` (`dns.qry.type == 16`) or `CNAME`/`NULL` records carrying staged responses, and `NXDOMAIN` bursts (`dns.flags.rcode == 3`) when an encoder hits an offline or misconfigured authoritative server. Plotting `frame.time_delta_displayed` across a filtered flow also exposes fixed-interval C2 beacons immediately.

---

## Packet Visibility and Defensive Hygiene

- **Enforce TLS 1.3 with strict validation:** Legacy cleartext protocols (HTTP, FTP, Telnet, unauthenticated Redis/MQTT) expose session cookies and credentials to any passive tap or span port.
- **Lock down `SSLKEYLOGFILE` in production:** Never allow `SSLKEYLOGFILE` environment variables on production hosts, containers, or CI runners—exfiltrating those per-session secrets breaks Forward Secrecy retroactively for recorded traffic.
- **Alert on protocol anomalies at egress:** Tune Suricata, Zeek, or SIEM rules to flag spikes in DNS `NXDOMAIN` ratios, subdomain label lengths above ~45–50 characters, non-standard ICMP echo payload sizes, and outbound TLS ClientHellos missing expected SNI values.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/re/sui.gif)
