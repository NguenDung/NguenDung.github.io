---
title: "CyberDefenders — AWS CloudTrail & IAM Anomaly Investigation"
description: "Investigating unexpected AssumeRole calls, CreateAccessKey events, public S3 policy modifications, and impossible-region API activity in CloudTrail JSON."
pubDate: "2026-06-08"
slug: "blueteam-cloudtrail-iam-anomaly-triage"
category: "Forensics"
series: "blueteam"
seriesOrder: 12
difficulty: "Intermediate"
tags: ["cyberdefenders", "blue-team", "cloud-security", "threat-hunting", "automation", "forensics", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **CyberDefenders — AWS CloudTrail & IAM Anomaly Investigation**, focusing on **Cloud control-plane audit trails and IAM privilege escalation signals** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Core Concept & Architecture

Investigating unexpected AssumeRole calls, CreateAccessKey events, public S3 policy modifications, and impossible-region API activity in CloudTrail JSON.

### Why This Matters in Practice
Leaked long-lived IAM access keys let intruders enumerate permissions and spin up unauthorized resources across unused cloud regions within minutes.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Cloud control-plane audit trails and IAM privilege escalation signals |
| **Difficulty** | Intermediate |
| **Key Tags** | `#cyberdefenders` · `#blue-team` · `#cloud-security` · `#threat-hunting` · `#automation` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```bash
# Hunt IAM key creation and policy changes across CloudTrail JSON logs with jq
jq -r '.Records[] | select(.eventName | test("CreateAccessKey|AttachUserPolicy|PutBucketPolicy|ConsoleLogin")) | [.eventTime, .userIdentity.arn, .sourceIPAddress, .eventName] | @tsv' cloudtrail.json
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Replace static IAM access keys with short-lived OIDC / IAM Identity Center roles.
- **Check:** Alert on CloudTrail logging stops, root logins, and new IAM key creation.
- **Check:** Restrict allowed AWS regions with Service Control Policies (SCPs).

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
