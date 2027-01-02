---
title: "TryHackMe — Wireshark Traffic Analysis: Display Filters & Stream Reconstruction"
description: "Practical Wireshark display filter recipes for isolating HTTP objects, DNS lookups, TLS handshakes, and anomalous TCP resets cleanly."
pubDate: "2024-05-23"
slug: "thm-wireshark-traffic-analysis-lab"
category: "Forensics"
series: "tryhackme"
seriesOrder: 9
difficulty: "Beginner"
tags: ["tryhackme", "wireshark", "networking", "forensics", "blue-team"]
featured: false
comments: true
readingTime: 5
---

Typing `ip.addr != 10.10.1.5` into Wireshark to quiet down a chatty management host and watching almost nothing disappear from the packet list is practically a rite of passage. Every IPv4 header carries *two* `ip.addr` attributes (`ip.src` and `ip.dst`), so `ip.addr != 10.10.1.5` evaluates true whenever **either** endpoint is not `10.10.1.5`—meaning traffic to and from `10.10.1.5` stays right on screen. Wrapping negations as `!(ip.addr == 10.10.1.5)` fixes that immediately, and it illustrates why surgical filtering beats scrolling blindly through a 42,000-frame `.pcapng`.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Macro Triage: Establish Shape Before Reading Packets

Before writing packet-level filters, inspect the capture's macro distribution. In the Wireshark GUI, **Statistics -> Protocol Hierarchy** reveals protocol skew (for instance, DNS accounting for 35% of frames on a workstation capture), while **Statistics -> Conversations** sorted by Packets or Bytes highlights port-scan fans and high-volume exfiltration peers. **Statistics -> I/O Graphs** is equally underrated during incident triage: plotting packet rate per second immediately exposes periodic C2 beacons or sudden transfer spikes that vanish inside raw table views.

Wireshark also decodes application payloads through a layered dissector pipeline—first Ethernet/link headers, then IP, then TCP/UDP ports, and finally heuristic protocol dissectors. When an attacker runs plain HTTP over port `8080` or `9001`, heuristics usually classify it automatically; when a custom binary protocol or non-standard port throws Wireshark off, right-click a frame and use **Decode As** before writing application-layer display filters.

From the terminal, `capinfos` and `tshark` build that exact triage workflow before you ever open a stream:

```text
PCAP / PCAPNG
   │
   ├──▶ capinfos / io,phs    (time span, total bytes, protocol ratios)
   ├──▶ conv,tcp / conv,udp  (top talkers, short-lived SYN bursts)
   ├──▶ Display Filters      (slice protocol noise without altering disk file)
   └──▶ Follow / Export      (reassemble TCP streams, hash carved HTTP/SMB files)
```

```bash
# Quick metadata check: capture duration, packet count, and link encapsulation
capinfos -c -u -a -e suspect.pcapng
# File name:           suspect.pcapng
# Number of packets:   42180
# Capture duration:    614.22 seconds
# First packet time:   2024-05-20 14:02:11
# Last packet time:    2024-05-20 14:12:25

# Protocol hierarchy and top TCP conversations from CLI
tshark -r suspect.pcapng -q -z io,phs -z conv,tcp
```

---

## Capture Filters vs. Display Filters (and Logic Traps)

Keep **capture filters** (libpcap BPF syntax such as `tcp port 80 and not host 10.10.1.5`, applied before packets hit disk) distinct from **display filters** (`tcp.port == 80 && !(ip.addr == 10.10.1.5)`), which slice an existing trace nondestructively. Note that `tcp.port != 80` suffers the exact same dual-field trap as `ip.addr != ...` because packets have both `tcp.srcport` and `tcp.dstport`; always use `!(tcp.port == 80)`.

Practical display filter recipes cover most lab and SOC triage pivots. For DNS anomalies, filter queries only (`dns.flags.response == 0`) so cached answers do not double-count hits, and inspect unusually long hostnames (`dns.qry.name.len > 45`), bursts of `NXDOMAIN` responses (`dns.flags.rcode == 3`), or high volumes of `TXT` and `NULL` record lookups—classic signs of DNS tunneling or DGA domain generation. On the TCP side, `tcp.analysis.flags` surfaces transport health immediately: a run of `SYN` packets with zero `SYN-ACK` points to firewall drops or dead hosts, whereas immediate `RST` packets with unexpected IP TTL values often indicate an active inline IPS blocking a session.

```text
# Exclude noisy internal host and LAN discovery chatter safely
!(ip.addr == 10.10.1.5) && !(mdns || ssdp || nbns || arp)

# Isolate cleartext HTTP POST submissions and 4xx/5xx server errors
http.request.method == "POST" || http.response.code >= 400

# Flag DNS queries (skipping responses) with unusually long labels (potential tunneling)
dns.flags.response == 0 && dns.qry.name.len > 45

# Spot half-open SYN scans, resets, and TCP transport health issues
(tcp.flags.syn == 1 && tcp.flags.ack == 0) || tcp.flags.reset == 1
tcp.analysis.retransmission || tcp.analysis.zero_window

# Inspect TLS ClientHello SNI hostnames and TLS 1.2 certificates
tls.handshake.type == 1 && tls.handshake.extensions_server_name
tls.handshake.certificate
```

---

## Stream Reconstruction and What TLS 1.3 Hides

Once a display filter hits a suspicious packet, **Follow -> TCP Stream** (or `http` stream) instructs Wireshark to track sequence numbers, discard duplicate retransmissions, reorder out-of-order TCP segments, and display the reconstructed client/server dialogue. Filtering directly by `tcp.stream eq <N>` is far cleaner than filtering by IP and port alone, because it keeps the entire lifecycle of one socket together—including the initial three-way handshake, HTTP request/response headers (`Content-Type`, `Content-Length`, `Location` redirects), and whether the transfer ended with a clean `FIN` or an abrupt `RST`. For file transfers over HTTP or SMB, **File -> Export Objects -> HTTP / SMB** extracts complete payloads safely to disk rather than forcing manual hex carving.

Watch out for a common TLS forensics edge case when moving from older labs to modern traffic. In **TLS 1.2**, the server's X.509 certificate (`tls.handshake.certificate`) crosses the wire in cleartext, so filtering on `x509sat.printableString` easily catches generic self-signed certificates (`localhost`, `Some-State`). In **TLS 1.3**, everything after `ServerHello`—including the server certificate—is encrypted! Without an endpoint `SSLKEYLOGFILE` (`Edit -> Preferences -> Protocols -> TLS -> (Pre)-Master-Secret log filename`, or `tshark -o tls.keylog_file:keys.log`), unencrypted indicators narrow to `ClientHello` fields: **SNI** (`tls.handshake.extensions_server_name`), **ALPN**, and cipher/extension ordering (JA3/JA4 fingerprints that distinguish `curl`, Python `requests`, or Go binaries from standard browsers). Note that even when SNI is encrypted via ECH on modern CDNs, destination IP/ASN reputation and byte-volume asymmetry still separate interactive browsing from automated staging downloads.

---

## Headless Pivoting and Safe Artifact Carving with `tshark`

When triaging large captures or building reproducible evidence notes, `tshark` turns interactive clicks into deterministic pipelines:

```bash
# 1. Extract unique queried domains and record types
tshark -r suspect.pcapng -Y "dns.flags.response == 0" \
  -T fields -e ip.src -e dns.qry.name -e dns.qry.type | sort -u | head -n 20

# 2. Pivot on HTTP requests with host, URI, and User-Agent
tshark -r suspect.pcapng -Y "http.request" \
  -T fields -e frame.time_relative -e ip.src -e http.host -e http.request.method -e http.request.uri -e http.user_agent
# 142.811  10.10.42.19  cdn-updates.example  GET  /stage2.bin  curl/7.81.0

# 3. Inspect TLS SNI destinations and reassemble a specific TCP stream (e.g., stream 4)
tshark -r suspect.pcapng -Y "tls.handshake.extensions_server_name" \
  -T fields -e ip.src -e ip.dst -e tls.handshake.extensions_server_name | sort -u
tshark -r suspect.pcapng -q -z follow,tcp,ascii,4
```

To carve and fingerprint HTTP payloads without accidentally opening active binaries on your workstation:

```bash
mkdir -p ./carved_http
tshark -r suspect.pcapng --export-objects "http,./carved_http" -q
sha256sum ./carved_http/*
file ./carved_http/*
```

## From Packet Triage to Repeatable Detection

Once triage isolates an anomalous User-Agent, staging domain, or high-entropy DNS label, promote those indicators straight into Zeek/Suricata rules or SIEM saved searches—capturing both the exact `tcp.stream` transcript and SHA-256 hashes of carved objects so findings stay verifiable across teams. Even better, keep a small library of saved Wireshark filter buttons (`DNS Long Queries`, `HTTP Errors + POST`, `TCP Resets`, `TLS ClientHello`) so every new capture starts with a consistent thirty-second baseline rather than ad-hoc guesswork.

May every packet trace tell its story cleanly — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/utumno/sui.gif)
