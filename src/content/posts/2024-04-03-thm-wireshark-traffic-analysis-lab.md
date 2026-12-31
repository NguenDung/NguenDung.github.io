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
readingTime: 4
---

Hello again — **SuiiKawaii** here! ☄️✨ Opening a 50,000-frame PCAP in Wireshark and scrolling from packet #1 is a guaranteed way to burn through your lab timer. In TryHackMe's Wireshark rooms—and during real network incident triage—the trick is establishing a macro overview first, writing surgical display filters, and reconstructing streams without getting fooled by filter syntax quirks.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Macro Triage Before Filtering

Before typing a single filter, inspect the capture's shape. In the Wireshark GUI, open **Statistics -> Protocol Hierarchy** to see what percentage of traffic is TCP, HTTP, DNS, SMB, or TLS, then check **Statistics -> Conversations** (sorted by Bytes or Packets) to spot unusual external talkers or port-scanning fans.

On the command line, `capinfos` and `tshark` give that exact bird's-eye baseline in under a second:

```bash
# Quick metadata check: capture duration, packet count, and link encapsulation
capinfos -c -u -a -e suspect.pcapng
# File name:           suspect.pcapng
# Number of packets:   42180
# Capture duration:    614.22 seconds
# First packet time:   2024-05-20 14:02:11
# Last packet time:    2024-05-20 14:12:25

# Protocol hierarchy summary from CLI
tshark -r suspect.pcapng -q -z io,phs
```

If DNS makes up 40% of packets on a workstation capture, or an internal host has 900 short-lived SYN conversations to sequential ports on a single subnet, you already know where to pivot.

---

## Surgical Display Filters (and the `!=` Trap)

First, keep **capture filters** (BPF syntax like `tcp port 80 and host 10.10.1.5`) separate from Wireshark **display filters** (`tcp.port == 80 && ip.addr == 10.10.1.5`). Capture filters decide what gets written to disk; display filters slice an already-captured PCAP nondestructively.

The most common beginner bug in Wireshark is writing `ip.addr != 10.10.1.5` to hide a noisy host. Because every IPv4 packet has *two* `ip.addr` fields (`ip.src` and `ip.dst`), `ip.addr != 10.10.1.5` matches whenever **either** address isn't `10.10.1.5`—which is practically every packet! Always wrap negations with `!(...)`:

```text
# CORRECT exclusion of noisy internal host and broadcast chatter
!(ip.addr == 10.10.1.5) && !(mdns || ssdp || nbns || arp)

# Isolate cleartext HTTP POST submissions and non-standard 200/302 responses
http.request.method == "POST" || http.response.code >= 400

# Spot unsolicited DNS queries (queries only, skipping answers) and long subdomains (tunneling)
dns.flags.response == 0 && dns.qry.name.len > 45

# Inspect TLS ClientHello SNI hostnames & self-signed / rare certificates
tls.handshake.type == 1 && tls.handshake.extensions_server_name
tls.handshake.certificate

# Detect half-open SYN scans or sudden RST teardowns
(tcp.flags.syn == 1 && tcp.flags.ack == 0) || tcp.flags.reset == 1
```

---

## Stream Reconstruction & Encrypted Metadata

Once a filter hits an interesting packet, right-click and choose **Follow -> TCP Stream** (or **HTTP Stream**). Wireshark reassembles out-of-order segments, strips transport headers, and color-codes client requests versus server responses. For HTTP or SMB file transfers, **File -> Export Objects -> HTTP / SMB** carves transferred payloads cleanly into individual files without manual hex copying.

Even when traffic is TLS-encrypted and you lack the server's `SSLKEYLOGFILE`, the unencrypted handshake still leaks vital forensic indicators:
- **SNI (`tls.handshake.extensions_server_name`)**: Reveals which domain the client requested.
- **Certificate Subject / Issuer (`x509sat.printableString`)**: Surfaces default self-signed C2 certs (empty or generic `localhost` / `Some-State` fields).
- **JA3 / ALPN**: Identifies non-browser HTTP libraries masquerading on port 443.

---

## Repeatable Triage with `tshark`

When reviewing multiple captures—or extracting IOCs to feed into a SIEM—`tshark` turns interactive clicks into deterministic shell pipelines:

```bash
# 1. Extract unique queried domains and query types
tshark -r suspect.pcapng -Y "dns.flags.response == 0" \
  -T fields -e ip.src -e dns.qry.name -e dns.qry.type | sort -u | head -n 20

# 2. Pivot on HTTP requests with host, URI, and User-Agent
tshark -r suspect.pcapng -Y "http.request" \
  -T fields -e frame.time_relative -e ip.src -e http.host -e http.request.method -e http.request.uri -e http.user_agent
# 142.811  10.10.42.19  cdn-updates.example  GET  /stage2.bin  curl/7.81.0

# 3. Inspect TLS SNI and server IP pairs
tshark -r suspect.pcapng -Y "tls.handshake.extensions_server_name" \
  -T fields -e ip.src -e ip.dst -e tls.handshake.extensions_server_name | sort -u
```

To safely extract and hash transferred HTTP artifacts without accidentally opening them on your analysis workstation:

```bash
mkdir -p ./carved_http
tshark -r suspect.pcapng --export-objects "http,./carved_http" -q
sha256sum ./carved_http/*
file ./carved_http/*
```

By pairing Wireshark's Protocol Hierarchy and Export Objects UI with scripted `tshark` extraction, you cut triage time down to minutes and produce reproducible SHA-256 evidence every time.

---

## Thanks for reading!

May every packet trace tell its story cleanly — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
