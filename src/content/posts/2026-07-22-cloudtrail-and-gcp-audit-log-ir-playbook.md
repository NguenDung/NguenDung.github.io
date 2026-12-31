---
title: "Cloud Incident Response: Hunting AWS CloudTrail & GCP Audit Logs"
description: "High-signal queries for spotting IAM privilege escalation, impossible travel, stolen temporary STS tokens, and S3/GCS data staging during cloud breaches."
pubDate: "2026-07-22"
slug: "cloudtrail-and-gcp-audit-log-ir-playbook"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook","cloud-security","threat-hunting","blue-team","forensics"]
featured: false
comments: true
readingTime: 9
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Cloud Incident Response: Hunting AWS CloudTrail & GCP Audit Logs**, focusing on **Cloud control-plane forensics across IAM, STS AssumeRole, and storage access logs** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## 1. Overview & Security Context

High-signal queries for spotting IAM privilege escalation, impossible travel, stolen temporary STS tokens, and S3/GCS data staging during cloud breaches.

### Root Cause & Core Principle
Leaked developer credentials or SSRF against instance metadata endpoints allow rapid control-plane enumeration and silent persistence via new IAM access keys.

| Field | Detail |
|---|---|
| **Core Focus** | Cloud control-plane forensics across IAM, STS AssumeRole, and storage access logs |
| **Difficulty** | Intermediate |
| **Category** | Playbooks |
| **Tags** | `#playbook` · `#cloud-security` · `#threat-hunting` · `#blue-team` · `#forensics` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Quickly triage high-risk IAM and persistence events from archived CloudTrail JSON logs
jq -r '.Records[] | select(.eventName | test("CreateAccessKey|AttachUserPolicy|PutRolePolicy|StopLogging"))
  | [.eventTime, .eventName, .userIdentity.arn, .sourceIPAddress] | @tsv' cloudtrail.json
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Enforce IMDSv2 hop-limit 1 on EC2 and Shielded/Workload Identity on GKE to neutralize metadata SSRF.
- **Action:** Ship CloudTrail/Audit Logs to a separate write-once security archive account with MFA-delete enabled.
- **Action:** Alert immediately on `StopLogging`, `CreateAccessKey` for other principals, and cross-account `AssumeRole` spikes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
