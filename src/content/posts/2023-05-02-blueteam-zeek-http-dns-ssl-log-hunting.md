---
title: "CyberDefenders — Zeek Network Hunting: Correlating `conn`, `dns`, `http` & `ssl`"
description: "Pivoting rapidly across Zeek TSV/JSON logs by `uid` to uncover self-signed C2 certificates, long-lived beacons, and lateral SMB transfers."
pubDate: "2023-05-02"
slug: "blueteam-zeek-http-dns-ssl-log-hunting"
category: "Forensics"
series: "blueteam"
seriesOrder: 15
difficulty: "Intermediate"
tags: ["cyberdefenders","blue-team","threat-hunting","wireshark","networking"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **CyberDefenders — Zeek Network Hunting: Correlating `conn`, `dns`, `http` & `ssl`**, focusing on **Zeek `uid` cross-log pivoting, JA3/JA4 TLS fingerprinting, and beacon duration analysis** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Overview & Security Context

Pivoting rapidly across Zeek TSV/JSON logs by `uid` to uncover self-signed C2 certificates, long-lived beacons, and lateral SMB transfers.

### Root Cause & Core Principle
Full PCAP retention is expensive at enterprise scale; structured Zeek metadata logs preserve 95% of hunting signal at a fraction of storage cost.

| Field | Detail |
|---|---|
| **Core Focus** | Zeek `uid` cross-log pivoting, JA3/JA4 TLS fingerprinting, and beacon duration analysis |
| **Difficulty** | Intermediate |
| **Category** | Forensics |
| **Tags** | `#cyberdefenders` · `#blue-team` · `#threat-hunting` · `#wireshark` · `#networking` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Find top long-duration outbound connections and unusual self-signed TLS issuers in Zeek logs
zeek-cut id.orig_h id.resp_h id.resp_p duration orig_bytes resp_bytes < conn.log | sort -k4 -nr | head -15
zeek-cut server_name subject issuer validation_status < ssl.log | grep -v "ok" | sort -u | head -15
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Pivot by Zeek connection `uid` across `conn.log`, `dns.log`, `ssl.log`, and `files.log` for complete timelines.
- **Action:** Flag rare self-signed TLS certificates, empty SNI outbound HTTPS, and anomalous JA3/JA4 fingerprints.
- **Action:** Pair Zeek metadata with Suricata IDS alerts for high-precision network detection.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
