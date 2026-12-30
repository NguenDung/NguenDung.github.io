---
title: "TryHackMe — SOC Alert Triage: Correlating Web, Auth & Endpoint Logs"
description: "Turning isolated noisy alerts into crisp, evidence-backed incident tickets by joining reverse-proxy logs, IdP sign-ins, and host process telemetry."
pubDate: "2024-05-21"
slug: "thm-log-correlation-and-alert-triage"
category: "Forensics"
series: "tryhackme"
seriesOrder: 21
difficulty: "Intermediate"
tags: ["tryhackme", "blue-team", "threat-hunting", "forensics", "automation"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we walk through **TryHackMe — SOC Alert Triage: Correlating Web, Auth & Endpoint Logs**, breaking down **Multi-source log correlation and false-positive elimination** with clean commands, code patterns, and defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Overview & Technical Context

Turning isolated noisy alerts into crisp, evidence-backed incident tickets by joining reverse-proxy logs, IdP sign-ins, and host process telemetry.

### Root Cause & Security Principle
Evaluating a single alert in isolation causes false escalations or misses subtle multi-stage chains spanning web, identity, and host layers.

| Field | Detail |
|---|---|
| **Core Focus** | Multi-source log correlation and false-positive elimination |
| **Difficulty** | Intermediate |
| **Tags** | `#tryhackme` · `#blue-team` · `#threat-hunting` · `#forensics` · `#automation` |

---

## 2. Practical Reference & Verification

Here is the clean command or reference pattern used to analyze, verify, or harden this topic:

```bash
# Quick CLI triage of Nginx access logs for 5xx/403 bursts by source IP
awk '$9 ~ /^(401|403|500)$/ {print $1, $7, $9}' /var/log/nginx/access.log   | sort | uniq -c | sort -nr | head -n 20
```

### Analysis Notes
1. **Map the input & boundary first:** Confirm which bytes, headers, identities, or files cross from untrusted space into privileged logic.
2. **Automate repeatable checks:** Script parsing and verification in Python or Bash so results stay deterministic across labs and real audits.
3. **Pair every finding with a durable fix:** Prefer architectural controls (parameterization, AEAD, allow-lists, least privilege) over fragile patchwork filters.

---

## 3. Defensive Checklist

- **Action:** Verify asset criticality, user role, and source reputation before escalating.
- **Action:** Correlate timestamps in UTC across proxy, IdP, and EDR telemetry.
- **Action:** Record clear Who/What/When/Where/Evidence summaries in every closed ticket.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/homelab/Suiw.gif)
