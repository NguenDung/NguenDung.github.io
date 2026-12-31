---
title: "TryHackMe — Wireshark Traffic Analysis: Spotting Scans, Exfil & C2"
description: "Using Wireshark display filters and `tshark` statistics to detect SYN scans, DNS tunneling, cleartext auth, and anomalous HTTP user-agents."
pubDate: "2024-03-23"
slug: "thm-soc-l1-wireshark-traffic-analysis-room"
category: "Forensics"
series: "tryhackme"
seriesOrder: 32
difficulty: "Intermediate"
tags: ["tryhackme","forensics","wireshark","networking","threat-hunting"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **TryHackMe — Wireshark Traffic Analysis: Spotting Scans, Exfil & C2**, focusing on **Display filter craft, DNS query-length anomalies, and conversation statistics in PCAPs** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## 1. Overview & Security Context

Using Wireshark display filters and `tshark` statistics to detect SYN scans, DNS tunneling, cleartext auth, and anomalous HTTP user-agents.

### Root Cause & Core Principle
Covert C2 and data exfiltration channels stand out in packet captures through high-entropy DNS subdomains, periodic beacon jitter, or unusual HTTP POST ratios.

| Field | Detail |
|---|---|
| **Core Focus** | Display filter craft, DNS query-length anomalies, and conversation statistics in PCAPs |
| **Difficulty** | Intermediate |
| **Category** | Forensics |
| **Tags** | `#tryhackme` · `#forensics` · `#wireshark` · `#networking` · `#threat-hunting` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Inspect top DNS query lengths and unusual HTTP User-Agents quickly with tshark
tshark -r capture.pcap -Y "dns.qry.name" -T fields -e dns.qry.name | awk 'length($0)>45' | sort -u | head -20
tshark -r capture.pcap -Y "http.user_agent" -T fields -e http.user_agent | sort | uniq -c | sort -n
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Start every PCAP investigation with Protocol Hierarchy and Conversations statistics.
- **Action:** Check DNS subdomain length/entropy and NXDOMAIN bursts for DNS tunneling.
- **Action:** Extract and hash suspicious HTTP objects (`--export-objects`) inside an isolated VM.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
