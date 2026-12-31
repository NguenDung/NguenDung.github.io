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

Hello again — **SuiiKawaii** here! 👋✨ Opening a raw `.pcapng` for the first time can feel like staring into static, with ARP broadcasts, SSDP chatter, and background browser telemetry burying the traffic you actually care about. In **TryHackMe — Wireshark 101**, the real superpower isn't scrolling faster—it's learning how display filters and protocol dissectors slice a capture cleanly in seconds.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Capture Filters vs. Display Filters

Before typing a single expression, keep the boundary between **capture filters** and **display filters** crystal clear:

- **Capture filters** use Berkeley Packet Filter (BPF) syntax (`host 10.10.14.2 and port 443`) and run inside `libpcap`/`Npcap` *before* packets hit disk. Anything excluded is gone forever—great for high-volume taps, risky during incident response.
- **Display filters** (`http.request.method == "POST"`, `dns.flags.rcode == 3`) operate non-destructively on packets already recorded in the `.pcapng` file, using Wireshark's deep L2–L7 protocol dissectors.

One classic beginner pitfall is negation on dual-sided fields like `ip.addr`. Because every packet has both `ip.src` and `ip.dst`, writing `ip.addr != 10.0.2.15` evaluates to **true** whenever the *other* endpoint isn't `10.0.2.15`—meaning traffic to and from `10.0.2.15` still stays visible! Always wrap compound exclusions as `!(ip.addr == 10.0.2.15)`.

---

## Protocol Dissection: DNS, HTTP, and TLS SNI

Start every packet triage by looking at **Protocol Hierarchy** (`Statistics -> Protocol Hierarchy`) and **Conversations** (`Statistics -> Conversations`) so you know which protocols and top talkers dominate the trace before filtering. From there, pivot across the three highest-signal L7 views:

```text
# 1. Isolate DNS queries and NXDOMAIN (rcode 3) failures
dns.flags.response == 0 && !(dns.qry.type == 12)
dns.flags.rcode == 3

# 2. Hunt non-standard HTTP traffic, POST uploads, and suspicious User-Agents
http.request.method == "POST" || http.response.code >= 400
http.user_agent contains "curl" || http.user_agent contains "python"

# 3. Extract unencrypted TLS Server Name Indication (SNI) in ClientHello
tls.handshake.type == 1 && tls.handshake.extensions_server_name
```

Even when payload bytes are encrypted inside TLS 1.2 or 1.3, the initial `ClientHello` leaks the target hostname in cleartext via `tls.handshake.extensions_server_name` (unless Encrypted Client Hello / ECH is negotiated), alongside cipher suites and ALPN preferences. Comparing DNS answers against subsequent TLS SNI values quickly exposes hardcoded C2 IP connections (`tls.handshake.type == 1 && !tls.handshake.extensions_server_name`) or domain fronting mismatches.

On the CLI, `tshark` mirrors Wireshark's exact dissector engine so your queries remain reproducible in scripts and case notes:

```bash
$ sha256sum lab_capture.pcapng
9b41e0d7c3f8a1b544c912d6a03e7c21d4a79f0b1c8a5e2f3d6c8b1e4a7f9021  lab_capture.pcapng

$ tshark -r lab_capture.pcapng -t ad -Y "dns.qry.name or tls.handshake.type == 1" \
  -T fields -e frame.time -e ip.src -e ip.dst -e dns.qry.name -e tls.handshake.extensions_server_name | head -n 6
2025-09-04 11:14:02.118421  10.0.2.15  10.0.2.2     updates-cdn.internal.local
2025-09-04 11:14:02.142908  10.0.2.15  172.67.18.9  updates-cdn.internal.local
2025-09-04 11:14:05.881004  10.0.2.15  198.51.100.44                            cdn-edge.example-c2.invalid
```

Notice the `-t ad` flag (absolute date and time)—always normalize timestamps to UTC (`TZ=UTC tshark ...`) when correlating packet traces with host logs.

---

## Reassembling TCP Streams & Carving Objects

Single packet rows rarely tell the whole story for multi-segment HTTP responses, banner grabs, or cleartext shells. Once a suspicious packet stands out, filter down to its conversation index with `tcp.stream eq <N>` or right-click and choose **Follow -> HTTP Stream** (or **TCP Stream**).

Wireshark automatically handles TCP sequence reassembly, HTTP `Transfer-Encoding: chunked` decoding, and `Content-Encoding: gzip` decompression inside the **Follow HTTP Stream** view. For bulk file extraction—such as recovering staged scripts, executables, or images transferred over HTTP or SMB—`tshark` can carve every reassembled payload directly to disk for safe hashing:

```bash
$ mkdir -p ./carved_objects
$ tshark -r lab_capture.pcapng --export-objects http,./carved_objects -q
$ ls -la ./carved_objects && sha256sum ./carved_objects/*
-rw-r--r-- 1 analyst analyst 18432 Sep  4 11:20 stage2_update.bin
-rw-r--r-- 1 analyst analyst   612 Sep  4 11:20 config.json
e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  ./carved_objects/config.json
4d91a3c07b55e2f8a19c4b0e8d77a211f4c90e12b8a34d7e6f10c92b4e5a8813  ./carved_objects/stage2_update.bin
```

Never execute carved binaries on your analysis workstation—hash them first, inspect headers with `file` or `strings`, and detonate only inside an isolated sandbox.

---

## Automated Triage Sweep for Large Captures

When a lab or SOC escalation hands over a 500 MB capture, clicking through the GUI slows down fast. Pairing `tshark` field extraction with a quick `awk` or Python pass highlights odd ports running HTTP, unusually long DNS labels, and bare-IP TLS handshakes in one shot:

```bash
#!/usr/bin/env bash
set -euo pipefail
PCAP="${1:?Usage: $0 <capture.pcapng>}"

echo "[*] Top HTTP hosts and non-standard ports:"
tshark -r "$PCAP" -Y "http.request" -T fields -e tcp.dstport -e http.host -e http.request.uri \
  | awk -F'\t' '$1 != 80 && $1 != 8080 { printf "[!] Non-standard HTTP port %s -> %s%s\n", $1, $2, $3 }' \
  | sort -u | head -n 15

echo "[*] TLS ClientHellos missing SNI:"
tshark -r "$PCAP" -Y "tls.handshake.type == 1 && !tls.handshake.extensions_server_name" \
  -T fields -e ip.src -e ip.dst -e tcp.dstport | sort | uniq -c | sort -nr
```

---

## Analyst Takeaways & Defensive Habits

- **Hash before opening:** Compute and record the `sha256sum` of every `.pcapng` on intake, and keep the original file read-only (`chmod 444`).
- **Avoid the `ip.addr !=` trap:** Use `!(ip.addr == x.x.x.x)` when hiding noisy management or analyst hosts so bidirectional frames actually disappear.
- **Check non-standard ports:** Don't filter solely on `tcp.port == 80`; Wireshark's heuristic dissectors match `http` or `tls` regardless of port number unless a protocol is explicitly disabled.
- **Build custom profiles:** Configure a DFIR Wireshark profile with UTC timestamps, resolved hostname columns disabled during initial triage, and dedicated columns for `http.host` and `tls.handshake.extensions_server_name`.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
