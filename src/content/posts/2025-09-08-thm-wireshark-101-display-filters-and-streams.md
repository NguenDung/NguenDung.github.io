---
title: "TryHackMe — Wireshark 101: Essential Display Filters & Protocol Dissection"
description: "Isolating DNS, HTTP, and TLS SNI anomalies rapidly in Wireshark — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-10-09"
slug: "thm-wireshark-101-display-filters-and-streams"
category: "Forensics"
series: "tryhackme"
seriesOrder: 24
difficulty: "Beginner"
tags: ["tryhackme", "forensics", "wireshark", "networking"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 5
---

Almost everyone hits the same wall on their first `.pcapng` triage: you open a noisy capture full of ARP, SSDP, and browser telemetry, type `ip.addr != 10.0.2.15` to hide your own workstation, and watch every packet involving `10.0.2.15` stay right where it was. **TryHackMe — Wireshark 101** rewards understanding how Wireshark's filter engines and protocol dissectors actually evaluate packets rather than scrolling faster through thousands of frames.

![Suisei Intro](/assets/images/maze/suipad.gif)

---

## BPF Capture Filters vs. Wireshark's Display Engine

Before filtering a capture, separate the two engines sitting at opposite ends of the packet pipeline:

```text
  NIC ─▶ libpcap/Npcap BPF Capture Filter ─(drops on match)─▶ .pcapng on disk
                                                                     │
         Wireshark L2-L7 Dissector Tree ◀────────────────────────────┘
         (eth -> ip -> tcp -> http/tls) ─▶ Display Filter (non-destructive view)
```

- **Capture filters** compile into Berkeley Packet Filter (BPF) bytecode inside `libpcap`/`Npcap` (`host 10.10.14.2 and tcp port 443`) and discard unmatched frames *before* anything hits disk. Great for avoiding ring-buffer drops on busy taps, dangerous during incident response if you filter too tightly—also watch out for `802.1Q` VLAN tags, which shift L3 offsets in raw BPF expressions unless `vlan` is accounted for.
- **Display filters** (`http.request.method == "POST"`, `dns.flags.rcode == 3`) run non-destructively against decoded dissector fields inside the saved `.pcapng`.

That brings us back to the `ip.addr != 10.0.2.15` trap. Every IP packet carries **two** address fields (`ip.src` and `ip.dst`), and `ip.addr` matches either one. Writing `ip.addr != 10.0.2.15` therefore evaluates as `(ip.src != 10.0.2.15 || ip.dst != 10.0.2.15)`—which is **true** whenever the *remote* host isn't `10.0.2.15`! To exclude a host in both directions, always negate the equality expression instead: `!(ip.addr == 10.0.2.15)`.

---

## Protocol Dissection: DNS, HTTP, and TLS SNI

Start triage in **Statistics -> Protocol Hierarchy** and **Statistics -> Conversations** to see which L7 protocols and top talkers dominate the trace before narrowing down. From there, three display filters isolate the majority of suspicious activity:

```text
# 1. DNS queries (excluding reverse PTR chatter) and NXDOMAIN (rcode 3) failures
dns.flags.response == 0 && !(dns.qry.type == 12)
dns.flags.rcode == 3

# 2. HTTP POST uploads, error codes, and scripted User-Agents
http.request.method == "POST" || http.response.code >= 400
http.user_agent contains "curl" || http.user_agent contains "python"

# 3. Cleartext Server Name Indication (SNI) inside TLS ClientHello
tls.handshake.type == 1 && tls.handshake.extensions_server_name
```

Even when application payloads sit inside TLS 1.2 or TLS 1.3, the initial `ClientHello` (`tls.handshake.type == 1`) normally exposes the destination hostname via SNI (`tls.handshake.extensions_server_name`), supported cipher suites, and ALPN values (`h2`, `http/1.1`). Comparing DNS responses against the TLS SNI observed seconds later catches two classic evasion patterns: **direct-IP C2 callbacks** (`tls.handshake.type == 1 && !tls.handshake.extensions_server_name`) that skip DNS altogether, and **domain fronting or host-header mismatches** where the outer SNI differs from the resolved internal domain.

Two caveats matter in modern traffic: **TLS 1.3 encrypts the server `Certificate` message** (unlike TLS 1.2, where certificate CN/SAN fields remain cleartext), and **Encrypted Client Hello (ECH)** can hide the real inner SNI behind an outer CDN provider name. Unless you have pre-master secrets exported via `SSLKEYLOGFILE` in a controlled lab, rely on `ClientHello` metadata, timing, and destination IP reputation rather than expecting payload inspection inside TLS 1.3.

Reproducing those exact dissector queries from the CLI with `tshark` keeps your triage scriptable and timestamp-aligned (use `TZ=UTC` and `-t ad` for absolute date/time matching host logs):

```bash
$ sha256sum lab_capture.pcapng
9b41e0d7c3f8a1b544c912d6a03e7c21d4a79f0b1c8a5e2f3d6c8b1e4a7f9021  lab_capture.pcapng

$ TZ=UTC tshark -r lab_capture.pcapng -t ad -Y "dns.qry.name or tls.handshake.type == 1" \
  -T fields -e frame.time -e ip.src -e ip.dst -e dns.qry.name -e tls.handshake.extensions_server_name | head -n 6
2025-09-04 11:14:02.118421  10.0.2.15  10.0.2.2     updates-cdn.internal.local
2025-09-04 11:14:02.142908  10.0.2.15  172.67.18.9  updates-cdn.internal.local
2025-09-04 11:14:05.881004  10.0.2.15  198.51.100.44                            cdn-edge.example-c2.invalid
```

---

## TCP Stream Reassembly & Carving Objects Safely

Individual packets rarely reveal full HTTP headers, multi-segment scripts, or cleartext shell sessions. Once a frame stands out, isolate its conversation index with `tcp.stream eq <N>` or open **Follow -> HTTP Stream** (or **TCP Stream**).

Under the hood, Wireshark's TCP dissector orders sequence numbers, deduplicates retransmissions, unwraps `Transfer-Encoding: chunked`, and decompresses `Content-Encoding: gzip` bodies automatically. Before trusting an extracted binary, check **Analyze -> Expert Information** or filter for `tcp.analysis.lost_segment || tcp.analysis.retransmission`: if the capture sensor dropped frames mid-transfer under load, `--export-objects` can write a truncated file whose SHA-256 hash won't match the payload that actually landed on the victim endpoint, or fail to assemble the HTTP response body completely.

Note also that **Follow HTTP Stream** only reconstructs HTTP/1.x or decrypted HTTP/2 payloads cleanly; raw binary protocols or custom XOR-obfuscated TCP streams are better inspected in **Follow -> TCP Stream** switched to **Raw** or **Hex Dump** mode so non-printable bytes aren't mangled into ASCII dots.

For intact streams, `tshark` carves HTTP or SMB payloads straight to disk for hashing and static inspection:

```bash
$ mkdir -p ./carved_objects
$ tshark -r lab_capture.pcapng --export-objects http,./carved_objects -q
$ ls -la ./carved_objects && sha256sum ./carved_objects/*
-rw-r--r-- 1 analyst analyst 18432 Sep  4 11:20 stage2_update.bin
-rw-r--r-- 1 analyst analyst   612 Sep  4 11:20 config.json
e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  ./carved_objects/config.json
4d91a3c07b55e2f8a19c4b0e8d77a211f4c90e12b8a34d7e6f10c92b4e5a8813  ./carved_objects/stage2_update.bin
```

Never execute carved artifacts on your analysis machine—check `file` and `strings`, compare hashes against threat intel, and detonate only inside a disposable sandbox.

---

## Scripted Triage Sweep & Analyst Hygiene

On multi-hundred-megabyte captures, running a quick `tshark` pass surfaces odd HTTP ports and SNI-less TLS handshakes before you ever open the GUI:

```bash
#!/usr/bin/env bash
set -euo pipefail
PCAP="${1:?Usage: $0 <capture.pcapng>}"

echo "[*] HTTP requests over non-standard ports:"
tshark -r "$PCAP" -Y "http.request" -T fields -e tcp.dstport -e http.host -e http.request.uri \
  | awk -F'\t' '$1 != 80 && $1 != 8080 { printf "[!] Port %s -> %s%s\n", $1, $2, $3 }' \
  | sort -u | head -n 15

echo "[*] TLS ClientHellos missing SNI:"
tshark -r "$PCAP" -Y "tls.handshake.type == 1 && !tls.handshake.extensions_server_name" \
  -T fields -e ip.src -e ip.dst -e tcp.dstport | sort | uniq -c | sort -nr
```

- **Hash and lock captures on intake:** Record `sha256sum` and `chmod 444` the original `.pcapng` before touching it so accidental saves never overwrite evidence.
- **Disable active DNS resolution in Wireshark:** Leave **Resolve Network Addresses** off during triage so your workstation doesn't issue live PTR queries for external C2 IPs inside the capture!
- **Don't filter by port alone:** Wireshark's heuristic dissectors detect HTTP/TLS on arbitrary ports, and **Decode As...** (`tshark -d`) handles custom bindings cleanly when malware shifts standard services to high ports.
- **Build a dedicated DFIR profile:** Configure a clean profile in Wireshark with UTC timestamps (`View -> Time Display Format`), dedicated columns for `http.host` and `tls.handshake.extensions_server_name`, and coloring rules highlighting `tcp.analysis.flags` and HTTP `4xx`/`5xx` errors.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
