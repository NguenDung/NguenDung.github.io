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
readingTime: 4
---

Konbanwa, packet hunters — **SuiiKawaii** here! ✨ When you open a packet capture expecting a clean linear conversation, finding scrambled chunks and noisy decoy frames can throw you off fast. **picoCTF 2025 — Phantom Intruder** highlights a classic forensic pitfall: **capture frame order is not always chronological order**. Let's walk through how to triage, sort by timestamp, and reconstruct covert TCP payloads cleanly with `tshark` and Python.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## Why Frame Order Diverges from Reality

In Wireshark or `tshark`, the first column (`frame.number`) simply reflects the physical index at which a packet was written into the `.pcap` or `.pcapng` file. In real-world captures—and deliberately scrambled forensic exercises—packet records frequently appear out of chronological order due to:

- **Merged multi-sensor captures** (`mergecap -a` appending files instead of chronological interleaving)
- **NIC ring-buffer / multi-queue flush jitter** under bursty traffic
- **Asymmetric routing or TCP segment reordering** across the network path

If you blindly run `Follow -> TCP Stream` or concatenate payloads in `frame.number` order without checking `frame.time_epoch`, encoded chunks come out jumbled and fail base64 decoding.

---

## Rapid PCAP Reconnaissance with `tshark`

Start every packet triage by hashing the capture read-only, inspecting protocol distribution, and comparing `frame.number` against `frame.time_epoch` and TCP payload lengths:

```bash
# Preserve integrity and survey protocol & conversation breakdown
sha256sum myNetworkTraffic.pcap
tshark -r myNetworkTraffic.pcap -q -z io,phs
tshark -r myNetworkTraffic.pcap -q -z conv,tcp

# Inspect frames carrying application data alongside timestamps and lengths
tshark -r myNetworkTraffic.pcap -Y "tcp.len > 0" \
  -T fields -e frame.number -e frame.time_epoch -e tcp.seq -e tcp.len -e tcp.payload | head -n 15
```

Look at what jumps out when frames are out of chronological order:

```text
12   1740120418.412009000   1   12   6445303d3d0a...
13   1740120415.104882000   1   12   63476c6a6230...
14   1740120419.887104000   1   12   66513d3d0a...
```

Frame `13` has an **earlier** epoch timestamp (`1740120415.104...`) than Frame `12` (`1740120418.412...`). Notice also that noise packets often differ in `tcp.len` or TCP flags (for instance, decoy packets vs `PSH, ACK` exfiltration packets with fixed 4-byte or 12-byte base64 chunks). Checking `tshark`'s length distribution helps isolate the covert channel immediately:

```bash
# Group TCP data packets by payload length to separate signal from decoy noise
tshark -r myNetworkTraffic.pcap -Y "tcp.len > 0" -T fields -e tcp.len | sort | uniq -c | sort -nr
```

---

## Reconstructing Time-Ordered Payloads in Python

Once you know the filter expression that isolates the exfiltration stream (for example `tcp.len == 12` or `tcp.flags.push == 1 && tcp.len > 0`), pipe `tshark`'s fields into Python, sort by `(float(time_epoch), int(tcp_seq))`, decode hex to ASCII, and reassemble the base64 chunks cleanly:

```python
import base64
import subprocess

PCAP_PATH = "myNetworkTraffic.pcap"
DISPLAY_FILTER = "tcp.flags.push == 1 && tcp.len > 0"

def reconstruct_ordered_payload(pcap_path: str, display_filter: str) -> bytes:
    cmd = [
        "tshark",
        "-r", pcap_path,
        "-Y", display_filter,
        "-T", "fields",
        "-e", "frame.time_epoch",
        "-e", "tcp.seq",
        "-e", "tcp.len",
        "-e", "tcp.payload",
    ]
    raw_lines = subprocess.check_output(cmd, text=True).splitlines()

    records = []
    for line in raw_lines:
        parts = line.split("\t")
        if len(parts) != 4 or not parts[3]:
            continue
        ts, seq, length, hex_payload = float(parts[0]), int(parts[1]), int(parts[2]), parts[3]
        data = bytes.fromhex(hex_payload)
        records.append((ts, seq, length, data))

    # Sort strictly by capture epoch first, breaking ties with TCP sequence number
    records.sort(key=lambda item: (item[0], item[1]))

    combined = b"".join(item[3] for item in records)
    print(f"Reassembled {len(records)} chunks ({len(combined)} bytes): {combined!r}")
    return combined

if __name__ == "__main__":
    blob = reconstruct_ordered_payload(PCAP_PATH, DISPLAY_FILTER)
    # Attempt line-by-line or combined base64 decoding if chunks are base64-encoded
    for token in blob.split():
        try:
            print("Decoded chunk:", base64.b64decode(token, validate=True))
        except Exception:
            pass
```

Why decode chunk-by-chunk *and* check combined? Depending on how the exfiltration script sent data, each packet may carry either an independently padded base64 slice (ending in `=` or `==`) or one continuous base64 stream split across segments. Inspecting the raw joined bytes first makes it obvious which framing the sender used.

---

## Forensic & SOC Detection Takeaways

- **Normalize timestamps early:** When merging multi-sensor PCAPs, always use `reordercap` (`reordercap input.pcap sorted.pcap`) before running stream reassembly or automated parsers.
- **Filter TCP anomalies explicitly:** Flag `tcp.analysis.retransmission` and `tcp.analysis.out_of_order` during incident triage so duplicated segments never corrupt carved artifacts.
- **Hunt low-and-slow covert beacons:** Periodic small `PSH, ACK` frames to an unfamiliar port or host—especially payloads matching base64 character sets (`^[A-Za-z0-9+/=]+$`)—are a strong indicator of scripted command-and-control or staged exfiltration.

```bash
# Quick Wireshark/tshark anomaly audit for reordered or retransmitted segments
tshark -r myNetworkTraffic.pcap -Y "tcp.analysis.out_of_order or tcp.analysis.retransmission" \
  -T fields -e frame.number -e frame.time_epoch -e ip.src -e ip.dst -e tcp.seq | head -n 20
```

---

## Thanks for reading!

Keep your timelines chronological and your captures hashed — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
