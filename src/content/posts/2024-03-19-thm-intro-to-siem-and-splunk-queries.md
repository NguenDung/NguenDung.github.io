---
title: "TryHackMe — Intro to SIEM & Splunk SPL Query Patterns for SOC Analysts"
description: "Building fast, structured Splunk SPL queries for authentication anomalies, rare process trees, and outbound network spike triage."
pubDate: "2024-03-19"
slug: "thm-intro-to-siem-and-splunk-queries"
category: "Forensics"
series: "tryhackme"
seriesOrder: 17
difficulty: "Beginner"
tags: ["tryhackme", "blue-team", "threat-hunting", "windows-logs", "sigma", "forensics"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **TryHackMe — Intro to SIEM & Splunk SPL Query Patterns for SOC Analysts**, breaking down **Centralized SIEM ingestion, SPL aggregation, and baseline anomaly detection** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Overview & Technical Context

Building fast, structured Splunk SPL queries for authentication anomalies, rare process trees, and outbound network spike triage.

### Root Cause & Security Principle
Searching unindexed raw logs during an incident is slow; disciplined SPL filters by index, sourcetype, and stats aggregations surface anomalies in seconds.

| Field | Detail |
|---|---|
| **Core Focus** | Centralized SIEM ingestion, SPL aggregation, and baseline anomaly detection |
| **Difficulty** | Beginner |
| **Tags** | `#tryhackme` · `#blue-team` · `#threat-hunting` · `#windows-logs` · `#sigma` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```text
index=windows sourcetype=WinEventLog:Security EventCode=4625
| stats count values(Account_Name) as targeted_users by Source_Network_Address
| where count >= 15
| sort - count
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Always scope SPL searches with explicit index=, sourcetype=, and narrow time bounds.
- **Action:** Use stats, rare, and timechart to spot volume spikes and outlier hostnames.
- **Action:** Document saved searches and alert thresholds directly in a SOC runbook.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
