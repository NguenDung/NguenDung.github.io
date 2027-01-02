---
title: "CTF Field Lab — Tshark CLI Cookbook: Fast Stream & Object Extraction"
description: "Exporting HTTP objects, DNS queries, and custom fields from terminal scripts — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-07-26"
slug: "ctf-lab-tshark-cli-pcap-extraction-cookbook"
category: "Forensics"
series: "ctf-labs"
seriesOrder: 10
difficulty: "Beginner"
tags: ["ctf-labs", "forensics", "wireshark", "bash-cli"]
officialUrl: "https://ctftime.org/"
featured: false
comments: true
readingTime: 5
---

Opening a 600 MB `.pcapng` inside Wireshark's GUI over SSH or on a modest lab VM usually freezes your session before the progress bar hits 40%. Wireshark builds an interactive packet-tree state table in RAM for every frame, whereas `tshark` drives the exact same `libwireshark` dissectors and export engines in a linear stream straight to `stdout` or disk.

![Suisei Intro](/assets/images/homelab/Suiw.gif)

Always pass `-n` during triage. Without `-n`, `tshark` attempts live reverse PTR DNS lookups on captured IP addresses—which both stalls output on timeouts and leaks internal investigation IPs to your local resolver.

---

## Pre-Flight Capture Checks & Protocol Triage

Before running filters, treat the capture like forensic evidence: hash the file, check capture metadata with `capinfos`, and map protocol proportions with `-q -z` statistics taps. Pay special attention to `capinfos` snaplen warnings (`Packet size limited during capture`) and link-layer encapsulation (`Ethernet` vs `Linux cooked capture v2` when captured on `-i any`)—if a capture truncated frames at 96 bytes, carved files will always look corrupted later, and raw Layer-2 offsets won't match standard Ethernet headers.

When working with large captures, also consider `-2` (two-pass analysis). Standard single-pass `tshark` evaluates each packet as it arrives, whereas `-2` scans once to resolve forward references—such as matching HTTP requests to responses (`http.response_for.uri`), resolving TCP stream reassembly across out-of-order segments, or pairing DNS queries with their answers—before printing output on the second pass.

```text
  evidence.pcapng (sha256sum + capinfos snaplen check)
         │
         ├──▶ -q -z io,phs          ──▶ Protocol tree (cleartext HTTP? DNS spikes?)
         ├──▶ -q -z conv,tcp        ──▶ Asymmetric byte counts & beacon intervals
         │
         ├──▶ --export-objects      ──▶ Carve HTTP/SMB/TFTP MIME payloads
         ├──▶ -z follow,tcp,raw,ID  ──▶ Reassemble custom binary socket streams
         └──▶ -Y '...' -T fields    ──▶ Structured TSV tables (DNS exfil, HTTP2)
```

Remember the distinction between `-f` (BPF **capture** filter evaluated before packet parsing) and `-Y` (Wireshark **display** filter evaluated across decoded protocol fields). When reading existing `.pcapng` files, `-Y` is the workhorse:

```bash
sha256sum evidence.pcapng > evidence.sha256
capinfos -M evidence.pcapng
tshark -n -r evidence.pcapng -q -z io,phs
tshark -n -r evidence.pcapng -q -z conv,tcp | head -n 15

# Sample output:
# ===================================================================
# Protocol Hierarchy Statistics
# eth                                      frames:18420 bytes:14982104
#   ip                                     frames:18390 bytes:14979420
#     tcp                                frames:16110 bytes:14712040
#       tls                                frames:13904 bytes:13208910
#       http                               frames:1420  bytes:1248120
#         media                            frames:14    bytes:980412
#     udp                                frames:2280  bytes:267380
#       dns                                frames:2272  bytes:265910
# ===================================================================
```

Here `io,phs` immediately surfaces cleartext `http` carrying `media` payloads alongside 2,272 `dns` frames. In `conv,tcp`, compare `Frames A->B` vs `B->A` and byte symmetry: tiny identical bursts on regular intervals signal C2 beacons, whereas heavily skewed outbound byte counts point toward data staging or exfiltration.

---

## Carving HTTP Objects & Raw TCP Streams

When cleartext HTTP transports binaries, archives, or screenshots, `--export-objects` uses Wireshark's stream reassembly and HTTP parser to undo `Transfer-Encoding: chunked` and `Content-Encoding: gzip` automatically. You can swap `http` for `smb`, `tftp`, `imf`, or `dicom` depending on the protocol:

```bash
mkdir -p ./carved_http
tshark -n -r evidence.pcapng --export-objects http,./carved_http

# Inspect request URIs, status codes, and suspicious hosts
tshark -n -r evidence.pcapng -Y "http.request or http.response" \
       -T fields -e tcp.stream -e ip.src -e http.request.method \
       -e http.request.uri -e http.response.code | head -n 12

# Reassemble bidirectional stream 14 as raw binary bytes
tshark -n -r evidence.pcapng -q -z follow,tcp,raw,14 \
       | sed -n '/^===/,/^===/p' | grep -v '^===' | tr -d '\n' | xxd -r -p > stream14.bin
```

Keep two practical edge cases in mind when carving streams:

1. **Untrusted filenames:** `--export-objects` derives output filenames from HTTP `Content-Disposition` headers or URI paths. Inspect `./carved_http` with `ls -la` and `file` before opening anything—never trust a `.png` extension blindly.
2. **Directional isolation & retransmissions:** `follow,tcp,raw,14` interleaves both client-to-server and server-to-client bytes in capture order. When extracting a one-way upload over a custom binary protocol, filter by source IP and extract `-e tcp.payload` instead—and check `tcp.analysis.retransmission` or `tcp.analysis.out_of_order` if the decoded binary fails checksums.

---

## Decoding DNS Tunneling with `-T fields`

Because DNS routinely passes through strict egress firewalls, attackers and lab challenges encode stolen data into leftmost subdomain labels of `A` or `TXT` queries. Filter strictly on outbound queries (`dns.flags.response == 0`) so recursive resolver responses and `NXDOMAIN` bounces don't double every chunk:

```bash
# Extract outbound query timestamps, record types, and hostnames
tshark -n -r evidence.pcapng \
       -Y 'dns.flags.response == 0 && dns.qry.name matches "exfil\\.lab\\.local$"' \
       -T fields -e frame.time_relative -e dns.qry.type -e dns.qry.name \
       -E separator=$'\t' | head -n 10

# Sample output:
# 12.041822	16	666c61677b747368.exfil.lab.local
# 12.195004	16	61726b5f6669656c.exfil.lab.local
# 12.341219	16	645f6c61625f6f6b.exfil.lab.local
# 12.488910	16	7d.exfil.lab.local
```

Type `16` corresponds to `TXT` queries, and the leftmost labels are clean hex bytes. Decode them in capture order while deduplicating retransmissions:

```bash
tshark -n -r evidence.pcapng \
       -Y 'dns.flags.response == 0 && dns.qry.name matches "exfil\\.lab\\.local$"' \
       -T fields -e dns.qry.name \
       | awk -F'.' '!seen[$1]++ { printf "%s", $1 }' | xxd -r -p
```

Using `!seen[$1]++` in `awk` removes duplicate DNS retries **without** sorting chunks out of chronological order (`sort -u` would scramble the message). If a capture uses base32 or URL-safe base64 instead of hex, swap `xxd -r -p` for `tr '_-' '/+' | base64 -d`.

When pulling structured tables for other protocols—for example, resolved IP lists in DNS responses (`dns.a`) or multiple HTTP headers—use `-E header=y -E quote=d -E aggregator=,` alongside `-T fields`. Setting `aggregator=,` tells `tshark` how to join repeated fields inside a single packet cleanly instead of silently collapsing or misaligning columns in TSV output.

---

## TLS Decryption Boundaries (`SSLKEYLOGFILE`)

When authorized testing or a lab provides an `SSLKEYLOGFILE` (`CLIENT_RANDOM` for TLS 1.2 or `CLIENT_TRAFFIC_SECRET_0` for TLS 1.3), `tshark` decrypts TLS and HTTP/2 streams on the fly without altering the PCAP:

```bash
tshark -n -r tls_session.pcapng \
       -o tls.keylog_file:./sslkeys.log \
       -Y "http2.headers.path" \
       -T fields -e tcp.stream -e http2.headers.method -e http2.headers.path
```

Remember the cryptographic boundary: modern TLS 1.2 `(EC)DHE` and all TLS 1.3 cipher suites enforce **forward secrecy**. Having the server's RSA private key alone cannot decrypt captured traffic unless the client or server exported the ephemeral per-session secrets at capture time—and `tshark` requires the keylog file to stay readable alongside the capture when re-running filters.

---

## Scaling Triage & Translating Filters to Detection

- **Slice giant captures early:** Run `editcap -c 100000 huge.pcapng chunk.pcapng` before deep inspection so per-chunk filters stay fast and scriptable.
- **Dissect non-standard ports explicitly:** If a C2 channel runs HTTP over port `8443` without TLS, pass `-d tcp.port==8443,http` so `libwireshark` still applies HTTP field dissectors.
- **Turn triage filters into egress detections:** The exact `-Y` signatures you use here—long high-entropy DNS labels, spikes in `TXT`/`NULL` queries, and direct-IP HTTP transfers bypassing corporate proxies—map straight into Zeek or Suricata alerting rules.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
