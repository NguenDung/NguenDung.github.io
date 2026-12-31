---
title: "Cloud CTF — flAWS2 Defender: CloudTrail Event Triage with jq & Athena"
description: "Correlating AssumeRole, ListBuckets, and GetCallerIdentity anomalies in CloudTrail — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-01-23"
slug: "cloudctf-flaws2-defender-cloudtrail-json-hunting"
category: "Forensics"
series: "cloudctf"
seriesOrder: 8
difficulty: "Intermediate"
tags: ["cloudctf", "forensics", "aws", "threat-hunting"]
officialUrl: "https://flaws.cloud/"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Cloud CTF — flAWS2 Defender: CloudTrail Event Triage with jq & Athena**, focusing on **Correlating AssumeRole, ListBuckets, and GetCallerIdentity anomalies in CloudTrail** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## 1. Overview & Security Context

Correlating AssumeRole, ListBuckets, and GetCallerIdentity anomalies in CloudTrail — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Forensics** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Correlating AssumeRole, ListBuckets, and GetCallerIdentity anomalies in CloudTrail |
| **Difficulty** | Intermediate |
| **Category** | Forensics |
| **Tags** | `#cloudctf` · `#forensics` · `#aws` · `#threat-hunting` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```yaml
# Hardened Kubernetes Pod security baseline (Restricted PSA profile)
securityContext:
  runAsNonRoot: true
  runAsUser: 10001
  seccompProfile:
    type: RuntimeDefault
containers:
  - name: app
    securityContext:
      allowPrivilegeEscalation: false
      readOnlyRootFilesystem: true
      capabilities:
        drop: ["ALL"]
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

![Otsumachi](/assets/images/advice/cinema.gif)
