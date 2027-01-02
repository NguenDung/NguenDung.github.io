---
title: "TryHackMe — Zeek (Bro): Hunting Beacons & Anomalies via conn.log & dns.log"
description: "Analyzing structured Zeek JSON logs for periodic callbacks and DNS tunneling — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-10-17"
slug: "thm-zeek-network-metadata-and-conn-log-hunting"
category: "Forensics"
series: "tryhackme"
seriesOrder: 25
difficulty: "Intermediate"
tags: ["tryhackme", "forensics", "wireshark", "threat-hunting"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 6
---

Keeping full packet capture across multi-gigabit links burns through disk retention in hours, and scrolling raw frames doesn't scale once you need to spot a slow callback across 24 hours of enterprise traffic. **TryHackMe — Zeek (Bro)** teaches the operational shift from packet inspection to structured metadata: Zeek's event engine collapses L3–L7 sessions into compact logs (`conn.log`, `dns.log`, `http.log`, `ssl.log`) stitched together by a single shared connection identifier.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## Session Correlation & Dynamic Protocol Detection

Rather than saving raw payload bytes, Zeek tracks every 5-tuple flow in memory and emits one JSON/TSV summary per protocol layer, anchored by a unique `uid` (for example, `CHhWiK42Z8k3mR1a7j`):

```text
                       [Raw Packets / PCAP]
                                │
                                ▼
                   Zeek Event Engine + DPD
                                │
                 shared uid: CHhWiK42Z8k3mR1a7j
          ┌─────────────┬───────┴───────┬─────────────┐
          ▼             ▼               ▼             ▼
      conn.log       dns.log         ssl.log      http.log
   (FSM + bytes)  (qtype/rcode)   (SNI + JA3)   (URI + UA)
```

Two internals make Zeek particularly sharp for threat hunting:
1. **Cross-log `uid` pivoting:** Once an anomaly surfaces in `dns.log` or `conn.log`, grepping that exact `uid` across `ssl.log`, `http.log`, and `files.log` reconstructs the TLS SNI, certificate chain, HTTP method, and carved file hashes (`fuid`) without reopening a multi-gigabyte `.pcap`.
2. **Dynamic Protocol Detection (DPD):** Zeek runs signature analyzers against early payload bytes regardless of destination port. If malware speaks HTTP over `8443/tcp` or TLS over `4444/tcp`, `service` reflects the actual protocol (`"http"`, `"ssl"`) rather than trusting `/etc/services`.

When triaging an offline capture, enable JSON output directly from the command line so `jq` and Python scripts never break on TSV tab offsets:

```bash
$ zeek -Cr suspect_egress.pcap LogAscii::use_json=T
$ ls -lh *.log
-rw-r--r-- 1 analyst analyst 412K Sep 12 09:14 conn.log
-rw-r--r-- 1 analyst analyst  98K Sep 12 09:14 dns.log
-rw-r--r-- 1 analyst analyst  64K Sep 12 09:14 http.log
-rw-r--r-- 1 analyst analyst  51K Sep 12 09:14 ssl.log
```

---

## Dissecting `conn.log`: States, Byte Asymmetry & Tap Pitfalls

Every network flow leaves a record in `conn.log`. Three fields catch most lateral sweeps and outbound staging before you even open L7 logs:

| Field | What It Captures | Hunting Signal & Edge Cases |
|---|---|---|
| `conn_state` | Zeek's TCP/UDP state machine summary | `S0` (SYN only, no reply) or `REJ` bursts signal scans or blocked C2; `SF` is clean teardown; `RSTO`/`RSTR` flags abrupt resets; `SH`/`SHR` often indicates one-sided SPAN/TAP visibility |
| `service` | Protocol matched by DPD analyzers | `service: "http"` on `8443/tcp` or `service: null` on `443/tcp` indicates non-standard bindings or custom binary C2 |
| `orig_bytes` / `resp_bytes` | Application-layer payload volume (vs. `orig_ip_bytes`) | High `orig_bytes` over tiny `resp_bytes` flags data staging or exfiltration; check `orig_ip_bytes` when hunting empty-payload TCP ACK/keepalive channels |

Notice the distinction between `orig_bytes` and `orig_ip_bytes`: `orig_bytes` measures application payload derived from TCP sequence numbers, whereas `orig_ip_bytes` counts IP and transport headers. When hunting low-and-slow covert channels that encode bits in TCP options or send zero-payload `ACK` probes, `orig_bytes` stays `0` while `orig_ip_bytes` climbs steadily. Likewise, seeing widespread `SH` or `SHR` states usually means your sensor TAP only sees half of an asymmetric route—always verify capture placement before escalating `SH` bursts as an attack. Also watch `missed_bytes`: any non-zero value indicates packet drops along that flow, which can cause DPD to leave `service` blank even for standard HTTP or TLS sessions.

With `jq`, we can isolate internal hosts pushing far more payload bytes outbound than they receive back, especially when `service` is unidentifiable:

```bash
$ jq -r 'select(.orig_bytes != null and .resp_bytes != null)
  | select(.orig_bytes > (.resp_bytes * 10) and .orig_bytes > 50000)
  | [.ts, .uid, ."id.orig_h", ."id.resp_h", ."id.resp_p", .service // "unknown", .conn_state, .orig_bytes, .resp_bytes]
  | @tsv' conn.log | head -n 5
1726131012.441  C9xLp12aVb89k  10.20.4.18  198.51.100.77  8443  unknown  SF   2489120  18420
1726131145.109  Ck3Mn84qZx12p  10.20.4.18  198.51.100.77  8443  unknown  RSTO  512040   4110
```

---

## Catching C2 Beacons via Inter-Arrival Jitter

Interactive human browsing produces bursty, irregular request intervals and variable response sizes. Command-and-control implants, by contrast, sleep for an interval $T$ with small random jitter (for example, $60\,\text{s} \pm 10\%$). Over dozens of callbacks, that regularity shows up in `conn.log` as a low **coefficient of variation** ($\text{CV} = \sigma / \mu$) on consecutive inter-arrival deltas $\Delta t_i = t_{i+1} - t_i$.

The script below groups JSON `conn.log` records by `(id.orig_h, id.resp_h, id.resp_p)` and flags pairs with tight timing periodicity:

```python
import json, math
from collections import defaultdict

flows = defaultdict(list)
with open("conn.log") as f:
    for line in f:
        rec = json.loads(line)
        key = (rec["id.orig_h"], rec["id.resp_h"], rec["id.resp_p"])
        flows[key].append(rec["ts"])

for key, timestamps in flows.items():
    if len(timestamps) < 12:
        continue
    timestamps.sort()
    deltas = [b - a for a, b in zip(timestamps, timestamps[1:]) if b > a]
    mean_dt = sum(deltas) / len(deltas)
    if mean_dt < 1.0:
        continue
    std_dt = math.sqrt(sum((d - mean_dt) ** 2 for d in deltas) / len(deltas))
    cv = std_dt / mean_dt
    if cv < 0.25:
        print(f"BEACON_CANDIDATE {key[0]} -> {key[1]}:{key[2]} | count={len(timestamps)} mean={mean_dt:.2f}s cv={cv:.3f}")
```

Sample output against a simulated HTTP implant using 15% jitter:

```text
$ python3 hunt_beacons.py
BEACON_CANDIDATE 10.20.4.18 -> 203.0.113.55:443 | count=48 mean=60.14s cv=0.089
```

Two practical caveats keep this hunt sharp in real SOC data:
- **Benign low-CV noise:** NTP polls, Windows CRL/OCSP checks, Kubernetes health probes, and Slack/Teams heartbeats produce low CV values—baseline and allowlist known endpoints first, and exclude pairs with high `duration` single long-lived WebSockets that only appear once or twice.
- **High-jitter implants & sleep masks:** If an implant randomizes sleep between $30\,\text{s}$ and $120\,\text{s}$, timing CV rises past `0.25`; pairing timing distribution checks with **low variance in `orig_bytes` and `resp_bytes`** catches fixed-size check-ins even under heavy jitter. Once a pair stands out, pivot on its `uid` into `ssl.log` to check whether the JA3/JA4 client fingerprint matches a standard browser or a custom Go/Python TLS stack.

---

## Hunting DNS Tunneling & DGA in `dns.log`

Malware families frequently abuse DNS for covert command channels (`TXT`, `NULL`, or `CNAME` records) or Domain Generation Algorithms (`NXDOMAIN` storms). Measuring **FQDN length**, **record type**, and **Shannon entropy** ($H = -\sum p_i \log_2 p_i$) of the leftmost subdomain label surfaces Base32/hex-encoded payloads cleanly:

```bash
$ jq -r 'select(.query != null) | [.query, .qtype_name // "-", .rcode_name // "-"] | @tsv' dns.log \
  | awk -F'\t' '
    function entropy(s,   i,n,c,freq,p,h) {
      delete freq; n = length(s); if (n == 0) return 0
      for (i = 1; i <= n; i++) freq[substr(s, i, 1)]++
      h = 0
      for (c in freq) { p = freq[c] / n; h -= p * (log(p) / log(2)) }
      return h
    }
    {
      split($1, parts, "."); label = parts[1]
      ent = entropy(label)
      if (length($1) > 55 || ent > 3.8 || $2 == "TXT")
        printf "[!] len=%2d ent=%.2f type=%-5s rcode=%-8s %s\n", length($1), ent, $2, $3, $1
    }' | sort -u | head -n 6
[!] len=74 ent=4.41 type=TXT   rcode=NOERROR  4f7a9c12e8b031d6aa904e2c118f7b20.sync.bad-tunnel.example
[!] len=68 ent=4.29 type=TXT   rcode=NOERROR  9b1e440c21a7f3820d5c8910e43a6f11.sync.bad-tunnel.example
```

Encoded chunks typically push leftmost label entropy past `3.8` bits per character, while DGA families generate spikes of `NXDOMAIN` responses from a single internal host. Keep two practical caveats in mind when running this hunt: legitimate CDN/telemetry trackers (like anti-spam DNSBLs or cloud telemetry UUIDs) occasionally embed long hex strings, so always aggregate by parent apex domain rather than alerting on single queries; and **DNS-over-HTTPS (DoH)** or **DNS-over-TLS (DoT)** hides query names from `dns.log` completely, so block unauthorized port `853/tcp` and known DoH resolvers at the perimeter and pivot to `ssl.log` SNI and JA3/JA4 client fingerprints when hunting encrypted egress.

---

## Operationalizing Zeek Hunts

- **Standardize on JSON in `local.zeek`:** Set `redef LogAscii::use_json = T;` so SIEM ingest pipelines and `jq` rules never break when Zeek adds new columns.
- **Monitor sensor health:** Watch `capture_loss.log` and `notice.log` (`CaptureLoss`)—dropped packets silently turn normal `SF` flows into misleading `S0` or `RSTO` alerts and blind DPD.
- **Pivot end-to-end by `uid`:** Whenever `hunt_beacons.py` or a DNS entropy check flags a pair, inspect the matching `uid` across `ssl.log`, `http.log`, and `files.log` before isolating the endpoint.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Suisei Cheer](/assets/images/ai/ai.gif)
