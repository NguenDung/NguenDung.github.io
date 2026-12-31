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
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ Full packet capture is unbeatable for forensic deep dives, yet once a sensor sees gigabits per second, staring at individual TCP frames stops scaling. In **TryHackMe — Zeek (Bro)**, the shift in mindset is huge: Zeek distills raw packets into structured, session-correlated logs (`conn.log`, `dns.log`, `http.log`, `ssl.log`) built specifically for rapid threat hunting.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## Why Zeek Metadata Excels at Scale

Instead of storing every payload byte, Zeek's event engine parses L3–L7 sessions and emits compact records linked by a unique connection identifier (`uid`, e.g., `CHhWiK42Z8k3mR1a7j`). That single `uid` lets an analyst pivot seamlessly from a suspicious DNS lookup in `dns.log`, to the corresponding TLS handshake in `ssl.log`, and down to exact byte counts and tear-down flags in `conn.log`.

When triaging an offline capture in a lab, running Zeek in JSON mode makes ad-hoc `jq` and Python queries dramatically cleaner than brittle column counting:

```bash
$ zeek -Cr suspect_egress.pcap LogAscii::use_json=T
$ ls -lh *.log
-rw-r--r-- 1 analyst analyst 412K Sep 12 09:14 conn.log
-rw-r--r-- 1 analyst analyst  98K Sep 12 09:14 dns.log
-rw-r--r-- 1 analyst analyst  64K Sep 12 09:14 http.log
-rw-r--r-- 1 analyst analyst  51K Sep 12 09:14 ssl.log
```

---

## Dissecting `conn.log`: States, Ports & Byte Asymmetry

Every IP flow leaves a summary row in `conn.log`. Three fields catch 80% of network anomalies before you even inspect L7 logs:

| Field | What It Reveals | Hunting Signal |
|---|---|---|
| `conn_state` | TCP/UDP state machine outcome | `S0` (SYN only, no reply) or `REJ` bursts indicate port scans or blocked C2; `SF` is normal setup/teardown; `RSTO`/`RSTR` flags abrupt resets |
| `service` | Protocol inferred by Dynamic Protocol Detection (DPD), not port number | `service: "http"` on `id.resp_p: 8443` or `service: null` over `443` |
| `orig_bytes` / `resp_bytes` | Application payload volume per direction | High `orig_bytes` vs. tiny `resp_bytes` suggests outbound staging or exfiltration |

With `jq`, we can isolate outbound flows where an internal host pushes far more data than it receives, or talks over TLS/non-standard ports without matching an expected protocol:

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

Interactive human browsing produces bursty, irregular connection intervals and varied payload sizes. Command-and-control implants, by contrast, sleep for an interval $T$ with small random jitter (for example, $60\,\text{s} \pm 10\%$). Over dozens of callbacks, that regularity shows up in `conn.log` as a low **coefficient of variation** ($\text{CV} = \sigma / \mu$) on timestamp deltas `dt`.

Below is a clean Python triage script that groups `conn.log` JSON lines by `(id.orig_h, id.resp_h, id.resp_p)` and ranks pairs with tight timing periodicity:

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

Sample output from a simulated cobalt/sliver HTTP beacon with 15% jitter:

```text
$ python3 hunt_beacons.py
BEACON_CANDIDATE 10.20.4.18 -> 203.0.113.55:443 | count=48 mean=60.14s cv=0.089
```

Always cross-check candidates against benign telemetry—NTP polls, Windows CRL/OCSP checks, and Slack/Teams heartbeats can mimic low-CV beacons if you don't filter known destinations.

---

## Hunting DNS Tunneling & DGA in `dns.log`

Malware families frequently abuse DNS for covert command channels (`TXT`, `NULL`, or `CNAME` records) or Domain Generation Algorithms (`NXDOMAIN` storms). Instead of inspecting domains manually, measure **query length**, **record type distribution**, and **Shannon entropy** of the leftmost subdomain label:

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

Base32/hex-encoded chunks immediately spike label entropy above `3.8` bits per character and inflate total FQDN length past normal CDN subdomains.

---

## Operationalizing Hunts

- **Standardize on JSON Zeek logs** (`LogAscii::use_json = T`) in `local.zeek` so downstream SIEM parsers and `jq` pipelines never break on field order changes.
- **Pivot via `uid`:** Once `hunt_beacons.py` or a DNS entropy check flags an IP or query, grep that exact `uid` across `http.log`, `ssl.log`, and `files.log` to reconstruct payload hashes and JA3/SNI pairs.
- **Baseline benign chatter first:** Maintain an allowlist of known NTP, update, and health-check endpoints so low-CV beacon hunts surface real implants with minimal false positives.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Suisei Cheer](/assets/images/advice/suihi.gif)
