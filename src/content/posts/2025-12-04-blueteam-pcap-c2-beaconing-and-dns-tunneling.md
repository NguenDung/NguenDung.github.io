---
title: "CyberDefenders — Detecting C2 Beacons & DNS Tunneling in PCAPs"
description: "Identifying periodic beacon intervals, high-entropy DNS subdomains, JA3/TLS anomalies, and unusual outbound bytes in Wireshark and tshark."
pubDate: "2026-01-22"
slug: "blueteam-pcap-c2-beaconing-and-dns-tunneling"
category: "Forensics"
series: "blueteam"
seriesOrder: 4
difficulty: "Intermediate"
tags: ["cyberdefenders", "blue-team", "wireshark", "networking", "threat-hunting", "forensics", "sql-injection"]
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ Encryption hides HTTP request bodies and DNS tunnels encode commands inside benign-looking domain queries, yet attackers still can't hide **physics and statistics**. Today we'll walk through how I triage suspicious `.pcapng` captures using `tshark` and Python to catch periodic C2 beacons, high-entropy DNS tunnels, and anomalous TLS metadata.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Why Metadata Beats Payload Signatures

Modern implants use TLS 1.3 or malleable HTTP profiles that mimic CDN traffic, making static byte signatures brittle. However, two structural behaviors remain visible on the wire:
1. **Timing regularity:** Automated implants sleep for a fixed interval plus bounded jitter (e.g., 60s ± 15%), producing tightly clustered inter-arrival times ($\Delta t$) compared to bursty human browsing.
2. **Channel asymmetry & encoding:** DNS tunneling tools (`dnscat2`, `iodine`, Cobalt Strike DNS) stuff base32, hex, or encrypted bytes into subdomain labels, inflating label length, Shannon entropy, and `TXT`/`NULL` record volume.

---

## First-Pass Triage with `tshark`

Before opening Wireshark's GUI on a multi-gigabyte capture, summarize protocols, top talkers, TLS SNI hostnames, and suspiciously long DNS queries from the CLI:

```bash
# 1. Protocol hierarchy & TCP conversation summary
tshark -r capture.pcapng -q -z io,phs
tshark -r capture.pcapng -q -z conv,tcp | head -n 20

# 2. Extract TLS SNI and cipher/connection timestamps for periodicity checks
tshark -r capture.pcapng -Y "tls.handshake.type == 1" \
  -T fields -e frame.time_epoch -e ip.src -e ip.dst -e tls.handshake.extensions_server_name \
  > tls_handshakes.tsv

# 3. Export DNS queries for length and entropy scoring
tshark -r capture.pcapng -Y "dns.flags.response == 0" \
  -T fields -e frame.time_epoch -e ip.src -e dns.qry.name -e dns.qry.type \
  > dns_queries.tsv
```

Checking `conv,tcp` early often reveals long-lived or repeatedly reconnected `(src -> dst:443)` flows with tiny, consistent payload byte counts—classic heartbeat polling.

---

## Measuring Beacon Periodicity and Jitter

To separate a periodic C2 beacon from normal user traffic, compute the inter-arrival gaps $\Delta t_i = t_{i+1} - t_i$ per `(src, dst)` pair and inspect the **coefficient of variation** ($\text{CV} = \sigma / \mu$). A beacon with a 60-second sleep and 10% jitter yields $\mu \approx 60\text{s}$ and $\text{CV} < 0.15$, whereas human browsing typically has $\text{CV} > 1.0$.

```python
import csv
import statistics
from collections import defaultdict

flows = defaultdict(list)
with open("tls_handshakes.tsv", newline="") as fh:
    for row in csv.reader(fh, delimiter="\t"):
        if len(row) < 4:
            continue
        ts, src, dst, sni = float(row[0]), row[1], row[2], row[3] or "(no-sni)"
        flows[(src, dst, sni)].append(ts)

print(f"{'Source':15} {'Destination':15} {'SNI':28} {'N':>4} {'Mean(s)':>8} {'CV':>6}")
for (src, dst, sni), times in flows.items():
    if len(times) < 8:
        continue
    times.sort()
    deltas = [b - a for a, b in zip(times, times[1:]) if b - a > 0.5]
    if len(deltas) < 6:
        continue
    mean = statistics.mean(deltas)
    cv = statistics.pstdev(deltas) / mean if mean else 9.99
    if cv < 0.30:
        print(f"{src:15} {dst:15} {sni[:28]:28} {len(times):4d} {mean:8.2f} {cv:6.3f}")
```

---

## Hunting DNS Tunneling via Entropy and Label Length

Normal domains (`api.github.com`, `cdn.cloudflare.net`) have short human-readable labels and low character randomness. Tunneled subdomains pack encoded binary payloads into 30–63 byte labels, driving Shannon entropy $H(X) = -\sum p_i \log_2 p_i$ above `3.6–4.0` bits/char across hundreds of unique subdomains under one apex domain.

```python
import csv
import math
from collections import Counter, defaultdict

def shannon_entropy(s: str) -> float:
    counts = Counter(s)
    total = len(s)
    return -sum((c / total) * math.log2(c / total) for c in counts.values()) if total else 0.0

domains = defaultdict(lambda: {"queries": set(), "entropies": [], "types": Counter()})
with open("dns_queries.tsv", newline="") as fh:
    for row in csv.reader(fh, delimiter="\t"):
        if len(row) < 4 or not row[2]:
            continue
        qname, qtype = row[2].lower().rstrip("."), row[3]
        parts = qname.split(".")
        if len(parts) < 3:
            continue
        apex = ".".join(parts[-2:])
        sub = ".".join(parts[:-2])
        domains[apex]["queries"].add(qname)
        domains[apex]["entropies"].append(shannon_entropy(sub))
        domains[apex]["types"][qtype] += 1

for apex, info in sorted(domains.items(), key=lambda kv: len(kv[1]["queries"]), reverse=True)[:10]:
    avg_h = sum(info["entropies"]) / len(info["entropies"])
    if len(info["queries"]) > 25 and avg_h > 3.5:
        print(f"[SUSPECT] {apex} | unique={len(info['queries'])} | avg_H={avg_h:.2f} | qtypes={dict(info['types'])}")
```

Sample output flagging both channels cleanly:

```text
Source          Destination     SNI                          N Mean(s)     CV
10.10.20.45     198.51.100.88   cdn-telemetry.example       48   60.12  0.074

[SUSPECT] updates-ns.example | unique=412 | avg_H=4.18 | qtypes={'16': 390, '1': 22}
```

Here `qtypes={'16': 390}` reveals 390 DNS `TXT` queries (type `16`) to `updates-ns.example` with an average subdomain entropy of `4.18`, while `10.10.20.45` simultaneously beacons every ~60s with a `0.074` coefficient of variation.

---

## Validating TLS & Hardening Egress

Before declaring an alert true positive, check two quick falsification criteria:
- **Exclude legitimate telemetry/CDN noise:** NTP, Windows Update, and Slack/Teams health checks also poll periodically—compare the destination ASN, certificate issuer/validity window, and JA3/JA4 fingerprint against known endpoint software.
- **Inspect `NXDOMAIN` & `TXT` baselines:** Some anti-spam (DNSBL) and EDR reputation lookups emit high-entropy hashes in DNS queries; verify the `ip.src` belongs to a workstation rather than a mail relay or security appliance.

Defensively, **block direct outbound UDP/TCP port 53** at the perimeter firewall so every endpoint must traverse your internal recursive resolver where DNSRPZ, query logging, and rate limits can intercept tunneling attempts.

---

## Thanks for reading!

Keep watching those flow deltas — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
