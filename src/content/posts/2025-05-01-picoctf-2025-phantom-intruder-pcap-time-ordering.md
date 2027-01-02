---
title: "picoCTF 2025 — Phantom Intruder: Sorting Out-of-Order PCAP Payloads"
description: "Reconstructing fragmented TCP payloads by timestamp using tshark & Python — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-06-04"
slug: "picoctf-2025-phantom-intruder-pcap-time-ordering"
category: "Forensics"
series: "picoctf"
seriesOrder: 48
difficulty: "Beginner"
tags: ["picoctf", "forensics", "wireshark", "networking"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 5
---

Opening a `.pcap` in Wireshark and immediately clicking **Follow → TCP Stream** works right up until the day the capture file lies about time. In **picoCTF 2025 — Phantom Intruder**, the exfiltrated data sits right there inside small TCP packets, yet reading the capture from top to bottom yields gibberish mixed with decoy traffic. The culprit is a classic forensic trap: **physical record order inside a packet capture is not guaranteed to match chronological packet order**.

![Suisei Intro](/assets/images/natas/suipad.gif)

---

## Physical Frame Index vs. Wire Timeline

A `.pcap` or `.pcapng` file is essentially a header followed by a flat sequence of packet records. Each record stores a capture timestamp (`ts_sec` and `ts_usec` or nanoseconds) alongside the raw link-layer bytes. When Wireshark displays `frame.number`, it is simply counting `1, 2, 3, ...` in the order those records sit on disk—not sorting by `frame.time_epoch`.

In real incident-response captures, disk order and chronological order drift apart for several mundane reasons:

- **Concatenated captures:** Analysts or collection scripts combine multiple files with `mergecap -a` (append mode) instead of chronological merge.
- **Multi-queue NIC ring buffers:** High-throughput capture interfaces flush independent hardware queues out of lockstep under burst load.
- **Network-path reordering:** Asymmetric routing or middleboxes deliver later segments before earlier ones.

```text
Disk Record Order (frame.number)      Chronological Order (frame.time_epoch)
--------------------------------      --------------------------------------
#12  t=1740120418.412  "dE0==\n"      #13  t=1740120415.104  "cGljb0..."
#13  t=1740120415.104  "cGljb0..." -> #12  t=1740120418.412  "dE0==\n"
#14  t=1740120419.887  "fQ==\n"       #14  t=1740120419.887  "fQ==\n"
```

If you concatenate payloads in `frame.number` order, base64 slices end up transposed, padding bytes (`=` or `==`) land in the middle of the string, and decoding fails silently or spits out corrupted ASCII.

---

## Fingerprinting Signal vs. Decoy Traffic with `tshark`

Every forensic triage starts by hashing the evidence read-only and checking high-level capture metadata before drilling into individual packets. Both `capinfos` and `tshark` give you an immediate map of timing anomalies, protocol mix, and payload lengths:

```bash
# Hash the original capture and inspect capture order / duration metadata
sha256sum myNetworkTraffic.pcap
capinfos -o -u -c myNetworkTraffic.pcap

# Survey protocol hierarchy and TCP conversations
tshark -r myNetworkTraffic.pcap -q -z io,phs
tshark -r myNetworkTraffic.pcap -q -z conv,tcp

# List application-data frames with timestamps, flags, and payload lengths
tshark -r myNetworkTraffic.pcap -Y "tcp.len > 0" \
  -T fields -e frame.number -e frame.time_epoch -e tcp.stream -e tcp.flags.str -e tcp.len -e tcp.payload | head -n 15
```

Notice `capinfos -o`—its strict-time-order check tells you right away whether the capture contains out-of-order timestamps. From there, grouping `tcp.len` values exposes decoy noise versus structured exfiltration:

```bash
# Compare payload byte lengths across all TCP segments carrying data
tshark -r myNetworkTraffic.pcap -Y "tcp.len > 0" -T fields -e tcp.len | sort | uniq -c | sort -nr
```

Covert scripts frequently stand out because they emit fixed-size chunks (for example, 4-byte or 12-byte base64 blocks with the `PSH,ACK` flag set, `tcp.flags.push == 1`), whereas background handshake traffic or random chaff varies widely in size and lacks consistent timing.

---

## Reordering & Decoding Safely in Python

You have two clean ways to normalize time before reassembly: run Wireshark's companion CLI `reordercap` to produce a chronologically sorted copy, or sort explicitly in Python by `(frame.time_epoch, tcp.seq)` so you control tie-breaking when two frames share identical microsecond timestamps:

```bash
# Optional: create a chronologically sorted working copy without touching the original
reordercap myNetworkTraffic.pcap sorted_traffic.pcap
```

When writing the reassembly script, watch out for three subtle edge cases:

1. **Multi-stream collisions:** If multiple TCP streams exist, group or filter by `tcp.stream` (or 4-tuple) before sorting by `tcp.seq`, because Wireshark's relative `tcp.seq` restarts at `1` for every new connection.
2. **Duplicate retransmissions:** A retransmitted segment carries the same `tcp.seq` and payload at a later `frame.time_epoch`; deduplicate or filter out `tcp.analysis.retransmission` so chunks aren't repeated.
3. **Per-packet vs. continuous base64 framing:** A sender might base64-encode each 3-byte slice independently (leaving `=` padding inside the middle of the stream) or encode the full secret once and split it into 4-character segments.

```python
import base64
import subprocess

PCAP_PATH = "myNetworkTraffic.pcap"
DISPLAY_FILTER = "tcp.flags.push == 1 && tcp.len > 0 && !tcp.analysis.retransmission"

def extract_ordered_chunks(pcap_path: str, display_filter: str) -> list[bytes]:
    cmd = [
        "tshark",
        "-r", pcap_path,
        "-Y", display_filter,
        "-T", "fields",
        "-e", "frame.time_epoch",
        "-e", "tcp.stream",
        "-e", "tcp.seq",
        "-e", "tcp.payload",
    ]
    raw_lines = subprocess.check_output(cmd, text=True).splitlines()

    records = []
    for line in raw_lines:
        parts = line.split("\t")
        if len(parts) != 4 or not parts[3]:
            continue
        ts = float(parts[0])
        stream_id = int(parts[1])
        seq = int(parts[2])
        payload = bytes.fromhex(parts[3])
        records.append((ts, stream_id, seq, payload))

    # Sort strictly by capture epoch first, then stream/sequence
    records.sort(key=lambda item: (item[0], item[1], item[2]))
    return [item[3] for item in records]

if __name__ == "__main__":
    chunks = extract_ordered_chunks(PCAP_PATH, DISPLAY_FILTER)
    combined = b"".join(chunks)
    print(f"Ordered {len(chunks)} chunks ({len(combined)} bytes): {combined!r}")

    # Decode chunk-by-chunk first (handles independently padded base64 slices)
    decoded_parts = []
    for chunk in chunks:
        token = chunk.strip()
        try:
            decoded_parts.append(base64.b64decode(token, validate=True))
        except Exception:
            decoded_parts.append(token)
    print("Per-chunk decode:", b"".join(decoded_parts))

    # Fallback: decode as a single continuous base64 stream
    try:
        print("Stream decode:", base64.b64decode(combined.strip(), validate=True))
    except Exception:
        pass
```

---

## Forensic Hygiene & SOC Detection Takeaways

- **Normalize before automated carving:** In incident pipelines using Zeek, Suricata, or custom Python extractors, run `capinfos -o` during ingestion and sort out-of-order captures with `reordercap` before running stream reassembly.
- **Audit TCP anomalies explicitly:** Retransmissions, duplicate ACKs, and out-of-order flags often reveal packet loss, sensor overload, or deliberate evasion:

```bash
tshark -r myNetworkTraffic.pcap -Y "tcp.analysis.out_of_order or tcp.analysis.retransmission" \
  -T fields -e frame.number -e frame.time_epoch -e ip.src -e ip.dst -e tcp.seq | head -n 20
```

- **Hunt low-and-slow `PSH,ACK` beaconing:** Periodic small `PSH,ACK` segments to non-standard ports—especially ASCII payloads matching `[A-Za-z0-9+/=]`—are high-confidence indicators of scripted C2 staging or covert exfiltration.

---

## Thanks for reading!

Keep your timelines chronological and your captures hashed — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/crypto/sui.gif)
