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

Konmachi! **SuiiKawaii** here! ☄️✨ When a CTF forensics challenge or incident response ticket drops a 600 MB `.pcapng` on your lap, opening Wireshark's GUI over an SSH tunnel or low-RAM VM is a fast track to freezing your desktop. Today's field cookbook covers how to slice packet captures straight from the terminal with `tshark`—moving from blind scrolling to surgical stream and object extraction in seconds.

![Suisei Intro](/assets/images/homelab/Suiw.gif)

---

## Why Terminal PCAP Triage Wins Under Time Pressure

Wireshark's graphical dissector builds an interactive packet tree in memory for every frame, which slows down dramatically once captures cross a few hundred megabytes. `tshark` uses the exact same `libwireshark` dissectors, display filters (`-Y`), and export engines, except it streams results straight to `stdout` or disk. Add `-n` to disable reverse-DNS and port-name resolution, and you eliminate both artificial latency and accidental outbound PTR queries during triage.

Before running any parser, preserve evidence integrity: work on a read-only copy, record its SHA-256 digest, and verify the capture link-layer type with `capinfos`.

---

## Reconnaissance: Protocol Hierarchy & Conversation Triage

Every packet investigation starts with macro-level proportions: what protocols exist, which hosts talk the most, and whether unusual ports carry cleartext traffic. Use `-q` (quiet per-packet printing) paired with `-z` statistics taps to get an instant map of the capture.

```bash
sha256sum -c <<< "$(sha256sum evidence.pcapng)"
tshark -n -r evidence.pcapng -q -z io,phs
tshark -n -r evidence.pcapng -q -z conv,tcp | head -n 15

# Sample output:
# ===================================================================
# Protocol Hierarchy Statistics
# eth                                      frames:18420 bytes:14982104
#   ip                                     frames:18390 bytes:14979420
#     tcp                                  frames:16110 bytes:14712040
#       tls                                frames:13904 bytes:13208910
#       http                               frames:1420  bytes:1248120
#         media                            frames:14    bytes:980412
#     udp                                  frames:2280  bytes:267380
#       dns                                frames:2272  bytes:265910
# ===================================================================
```

Notice how `io,phs` immediately flags `http` carrying `media` payloads alongside 2,272 `dns` frames. From `conv,tcp`, sort mentally by total bytes transferred in either direction—small repeated bursts often mark C2 beacons, while asymmetric outbound byte counts hint at exfiltration.

---

## Carving HTTP Objects & Reassembling TCP Streams

When cleartext HTTP carries stage-two payloads, archives, or screenshots, you rarely need manual hex copying. `tshark` exposes Wireshark's built-in object exporter right on the CLI via `--export-objects`. For custom protocols or raw sockets that do not match an HTTP MIME body, pivot straight to `follow,tcp`.

```bash
mkdir -p ./carved_http
tshark -n -r evidence.pcapng --export-objects http,./carved_http

# Inspect request URIs, status codes, and custom exfil headers
tshark -n -r evidence.pcapng -Y "http.request or http.response" \
       -T fields -e tcp.stream -e ip.src -e http.request.method \
       -e http.request.uri -e http.response.code | head -n 12

# Reassemble stream 14 as ASCII or raw binary bytes
tshark -n -r evidence.pcapng -q -z follow,tcp,raw,14 \
       | sed -n '/^===/,/^===/p' | grep -v '^===' | tr -d '\n' | xxd -r -p > stream14.bin
```

Be careful when piping `--export-objects` output on untrusted captures: filenames come directly from HTTP headers (`Content-Disposition` or URI paths), so always inspect `./carved_http` with `ls -la` and `file` before executing or opening anything. When reassembling `follow,tcp,raw,<stream_id>`, stripping the header/footer `===` markers and decoding hex with `xxd -r -p` preserves exact binary framing without newline corruption.

---

## Extracting DNS Tunneling & Custom Field Tables

Attackers and CTF authors love hiding flags inside subdomain labels of `A` or `TXT` queries because DNS routinely bypasses strict egress proxies. Rather than clicking through hundreds of packets, filter exclusively on outbound queries (`dns.flags.response == 0`) and emit structured fields with `-T fields`.

```bash
# Extract unique subdomain chunks in capture order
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

Once you spot hex-encoded leftmost labels on type `16` (`TXT`) queries, a two-stage pipe cleans and decodes the payload cleanly:

```bash
tshark -n -r evidence.pcapng \
       -Y 'dns.flags.response == 0 && dns.qry.name matches "exfil\\.lab\\.local$"' \
       -T fields -e dns.qry.name \
       | awk -F'.' '!seen[$1]++ { printf "%s", $1 }' | xxd -r -p
```

Deduping with `!seen[$1]++` prevents DNS retransmissions from duplicating chunks in your reconstructed byte stream—a classic pitfall in noisy captures.

---

## TLS Keylog Decryption & Capture Hygiene

If your lab capture includes TLS 1.2/1.3 traffic generated with `SSLKEYLOGFILE` (for example from `curl`, Chromium, or OpenSSL clients during authorized testing), `tshark` can decrypt HTTP/2 and TLS streams inline without modifying the original PCAP:

```bash
tshark -n -r tls_session.pcapng \
       -o tls.keylog_file:./sslkeys.log \
       -Y "http2.headers.path" \
       -T fields -e tcp.stream -e http2.headers.method -e http2.headers.path
```

Keep one cryptographic limitation in mind: modern ECDHE cipher suites provide forward secrecy, meaning an RSA private key alone will **not** decrypt captured sessions unless the ephemeral session secrets (`CLIENT_RANDOM` / `CLIENT_HANDSHAKE_TRAFFIC_SECRET`) were logged at capture time.

---

## Field Triage & Defensive Takeaways

- **Split huge captures early:** Use `editcap -c 100000 huge.pcapng chunk.pcapng` to break multi-gigabyte dumps into manageable slices before deep dissection.
- **Avoid resolver leaks:** Always include `-n` so `tshark` never leaks internal investigation indicators via live DNS lookups.
- **Instrument egress defenses:** The same `-Y` filters you write for CTF DNS-tunneling recovery translate directly into detection engineering baselines—flagging high-entropy subdomains, abnormal `TXT`/`NULL` record ratios, and unproxied direct-IP HTTP transfers.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
