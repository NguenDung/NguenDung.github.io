---
title: "Root-Me — Forensic Triage: Disk Carving, Inodes & Sleuth Kit Basics"
description: "Inspecting filesystem timelines and recovering unallocated entries safely — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-05-04"
slug: "rootme-forensic-deleted-file-recovery-and-carving"
category: "Forensics"
series: "rootme"
seriesOrder: 44
difficulty: "Intermediate"
tags: ["rootme", "forensics", "disk-memory", "linux"]
officialUrl: "https://www.root-me.org/"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Root-Me — Forensic Triage: Disk Carving, Inodes & Sleuth Kit Basics**, focusing on **Inspecting filesystem timelines and recovering unallocated entries safely** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## 1. Overview & Security Context

Inspecting filesystem timelines and recovering unallocated entries safely — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Forensics** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Inspecting filesystem timelines and recovering unallocated entries safely |
| **Difficulty** | Intermediate |
| **Category** | Forensics |
| **Tags** | `#rootme` · `#forensics` · `#disk-memory` · `#linux` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Reproducible packet & artifact integrity triage
sha256sum evidence.pcapng
tshark -r evidence.pcapng -q -z io,phs
tshark -r evidence.pcapng -Y "dns.qry.name or http.request" \
       -T fields -e frame.time_utc -e ip.src -e dns.qry.name -e http.host | head -n 25
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, binaries, or cloud events cross into privileged logic.
2. **Verify reproducibly:** Script deterministic verification checks so fixes remain testable in CI and post-patch audits.
3. **Harden structurally:** Replace brittle blocklists with architecture-level guarantees (strict schemas, AEAD, least privilege, and modern compiler mitigations).

---

## 3. Defensive Checklist

- **Action:** Hash and snapshot evidence read-only before running triage parsers to preserve forensic integrity.
- **Action:** Correlate multiple independent telemetry sources (PCAP, Sysmon/auditd, RAM, filesystem timelines).
- **Action:** Convert validated hunting queries into versioned Sigma/SIEM detections tested against benign baselines.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
