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

Hitting **Follow → TCP Stream** in Wireshark usually turns packet noise into readable text within three seconds—right up until the day your capture file lies about time. In **picoCTF 2025 — Phantom Intruder**, the exfiltrated data sits in plain sight inside small TCP payloads, yet concatenating frames top to bottom produces scrambled base64 chunks with `=` padding stranded in the middle. The root cause is a classic network-forensics gotcha: **physical record order on disk is not guaranteed to match chronological wire order**.

![Suisei Intro](/assets/images/natas/suipad.gif)

---

## How PCAP Disk Layout Diverges from Wire Time

A classic `.pcap` file starts with a 24-byte global header (carrying a magic number such as `0xa1b2c3d4` for microsecond resolution or `0xa1b23c4d` for nanoseconds, plus the link-layer encapsulation type) followed by flat packet records. Each record stores its own `ts_sec` and `ts_usec` capture timestamp ahead of `incl_len`, `orig_len`, and the raw frame bytes. Its modern successor, `.pcapng`, wraps frames inside Enhanced Packet Blocks (`EPB`) paired with Interface Description Blocks (`IDB`), allowing one file to interleave traffic captured across multiple network interfaces.

When Wireshark displays `frame.number`, it is simply counting `1, 2, 3, ...` in file-offset order as it parses records sequentially—not sorting by `frame.time_epoch`. In production packet captures, disk order and wire timeline diverge for three common reasons:

- **Appended captures:** Analysts or collection daemons concatenate rolling capture files with `mergecap -a` instead of merging chronologically.
- **Multi-queue RSS NIC buffers:** High-rate capture taps flush parallel RX ring buffers independently under burst load, landing later packets slightly earlier on disk.
- **Asymmetric path reordering:** Middleboxes or multi-path routing deliver out-of-order TCP segments to the sensor.

```text
Disk Record Order (frame.number)        Chronological Order (frame.time_epoch)
--------------------------------        --------------------------------------
#12  t=1740120418.412  stream=4 "dE0=="  #13  t=1740120415.104  stream=5 "cGljb0"
#13  t=1740120415.104  stream=5 "cGljb0" #12  t=1740120418.412  stream=4 "dE0=="
#14  t=1740120419.887  stream=6 "fQ=="   #14  t=1740120419.887  stream=6 "fQ=="
```

Notice the second trap in that diagram: if an exfiltration script opens a *separate* short-lived TCP connection (`tcp.stream`) per chunk, Wireshark resets relative `tcp.seq` to `1` for each stream. That means neither `frame.number` nor `tcp.seq` can reassemble chunks across streams—only `frame.time_epoch` ties the fragments together!

---

## Isolating Signal from Chaff with `capinfos` & `tshark`

Before touching packets, hash the original evidence read-only so you have a verifiable chain-of-custody baseline, then inspect capture metadata. `capinfos -o` runs a strict chronological check and immediately warns you if timestamps walk backward anywhere on disk. Pairing that with `tshark -z io,phs` (protocol hierarchy statistics) and `tshark -z conv,tcp` (conversation table showing frame counts, byte totals, and relative start times per 4-tuple) gives you an instant map of where data actually moved:

```bash
sha256sum myNetworkTraffic.pcap
capinfos -o -u -c myNetworkTraffic.pcap

# Survey protocol mix and TCP conversation breakdown
tshark -r myNetworkTraffic.pcap -q -z io,phs
tshark -r myNetworkTraffic.pcap -q -z conv,tcp

# Inspect data-carrying segments with epoch timestamps, stream IDs, and flags
tshark -r myNetworkTraffic.pcap -Y "tcp.len > 0" \
  -T fields -e frame.number -e frame.time_epoch -e tcp.stream -e tcp.flags.str -e tcp.len -e tcp.payload | head -n 15
```

Look closely at the `tcp.flags.str` column in that output. Wireshark renders active TCP flags as a fixed 12-character bitmask string: `·······AP···` marks `PSH,ACK` (push buffered application bytes immediately to the socket), `·······A····` marks a bare `ACK`, and `········S···` marks a `SYN`. Filtering out pure handshakes, teardowns, and zero-byte keep-alives narrows the noise down to frames carrying actual payload bytes. From there, grouping `tcp.len` values quickly separates scripted exfiltration from background chatter:

```bash
tshark -r myNetworkTraffic.pcap -Y "tcp.len > 0" -T fields -e tcp.len | sort | uniq -c | sort -nr
```

Covert beaconing scripts frequently stand out by emitting small, uniform payloads (such as 4-byte or 12-byte base64 chunks) with the `PSH,ACK` flag set (`tcp.flags.push == 1`), whereas decoy chatter and normal handshakes scatter across erratic sizes and TCP states.

---

## Normalizing Timestamps & Decoding Safely in Python

When you want Wireshark's GUI or Zeek to behave cleanly, build a chronologically sorted working copy with `reordercap` without modifying the original evidence:

```bash
reordercap myNetworkTraffic.pcap sorted_traffic.pcap
capinfos -o sorted_traffic.pcap
```

In automated Python extractors, sorting directly by `(frame.time_epoch, tcp.stream, tcp.seq)` handles multi-stream exfiltration and breaks ties deterministically if two packets land within the same microsecond. Why include all three fields in the sort key instead of `frame.time_epoch` alone? Because high-speed loopback or burst captures frequently log adjacent segments from the same TCP write with identical microsecond timestamps; adding `(tcp.stream, tcp.seq)` preserves byte order within each socket whenever timestamps collide. Three subtle parsing edge cases are worth guarding against before decoding:

1. **`tshark` hex formatting differences:** Depending on Wireshark version and profile settings, `-e tcp.payload` prints either continuous hex (`63476c...`) or colon-separated octets (`63:47:6c:...`). Always `.replace(":", "")` before `bytes.fromhex()`.
2. **Retransmissions & keep-alives:** Filter out `!tcp.analysis.retransmission` and require `tcp.len > 0` so duplicate frames or zero-window probes don't double-insert chunks.
3. **Per-chunk vs. continuous base64 framing:** A sender may encode each 3-byte slice independently (leaving `=` padding inside intermediate packets) or base64-encode the whole payload once and split it into fixed slices. Calling `base64.b64decode(..., validate=True)` prevents invalid chaff bytes from silently decoding into garbage—and checking both decoding modes avoids false negatives when inspecting unknown exfiltration scripts.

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
        payload = bytes.fromhex(parts[3].replace(":", ""))
        records.append((ts, stream_id, seq, payload))

    records.sort(key=lambda item: (item[0], item[1], item[2]))
    return [item[3] for item in records]

if __name__ == "__main__":
    chunks = extract_ordered_chunks(PCAP_PATH, DISPLAY_FILTER)
    combined = b"".join(chunks)
    print(f"Ordered {len(chunks)} chunks ({len(combined)} bytes): {combined!r}")

    decoded_parts = []
    for chunk in chunks:
        token = chunk.strip()
        try:
            decoded_parts.append(base64.b64decode(token, validate=True))
        except Exception:
            decoded_parts.append(token)
    print("Per-chunk decode:", b"".join(decoded_parts))

    try:
        print("Stream decode:", base64.b64decode(combined.strip(), validate=True))
    except Exception:
        pass
```

---

## Forensic Hygiene & SOC Detection Takeaways

- **Verify chronological order before automated carving:** In DFIR pipelines feeding Zeek, Suricata, or custom Python parsers, run `capinfos -o` on ingestion and normalize out-of-order captures with `reordercap` before stream reassembly.
- **Keep sensor clocks synchronized:** When aggregating captures across multiple taps or SPAN ports, NTP/PTP clock skew of even a few milliseconds can reorder tightly spaced packets—making cross-stream correlation unreliable unless timestamps share a disciplined clock source.
- **Hunt TCP anomalies and small `PSH,ACK` beacons:** Audit retransmission and out-of-order bursts explicitly, and flag periodic low-byte `PSH,ACK` flows carrying base64-alphabet ASCII (`[A-Za-z0-9+/=]`) to unusual ports:

```bash
tshark -r myNetworkTraffic.pcap -Y "tcp.analysis.out_of_order or tcp.analysis.retransmission" \
  -T fields -e frame.number -e frame.time_epoch -e ip.src -e ip.dst -e tcp.seq | head -n 20
```

---

## Thanks for reading!

Keep your timelines chronological and your captures hashed — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/crypto/sui.gif)
