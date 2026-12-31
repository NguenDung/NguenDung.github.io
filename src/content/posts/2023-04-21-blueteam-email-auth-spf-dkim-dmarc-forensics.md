---
title: "CyberDefenders — Email Header Forensics: SPF, DKIM, DMARC & Relay Hops"
description: "Reading `Received:` chains bottom-up, spotting spoofed `From:` vs `Return-Path:`, and auditing DMARC alignment during phishing triage."
pubDate: "2023-04-21"
slug: "blueteam-email-auth-spf-dkim-dmarc-forensics"
category: "Forensics"
series: "blueteam"
seriesOrder: 14
difficulty: "Beginner"
tags: ["cyberdefenders","blue-team","phishing","forensics","networking"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **CyberDefenders — Email Header Forensics: SPF, DKIM, DMARC & Relay Hops**, focusing on **Tracing true originating SMTP relays and verifying SPF/DKIM/DMARC alignment** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## 1. Overview & Security Context

Reading `Received:` chains bottom-up, spotting spoofed `From:` vs `Return-Path:`, and auditing DMARC alignment during phishing triage.

### Root Cause & Core Principle
Missing or `p=none` DMARC policies allow attackers to spoof trusted corporate display domains while passing superficial visual checks.

| Field | Detail |
|---|---|
| **Core Focus** | Tracing true originating SMTP relays and verifying SPF/DKIM/DMARC alignment |
| **Difficulty** | Beginner |
| **Category** | Forensics |
| **Tags** | `#cyberdefenders` · `#blue-team` · `#phishing` · `#forensics` · `#networking` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```bash
# Inspect SPF and DMARC DNS policies for a target domain during phishing triage
dig +short TXT example.com | grep -i "v=spf1"
dig +short TXT _dmarc.example.com
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Always trace `Received:` headers from bottom (earliest hop) to top (recipient MX) and compare timestamps.
- **Action:** Enforce DMARC `p=reject` with DKIM signing and strict SPF alignment on organizational domains.
- **Action:** Detonate suspicious `.eml` attachments and URLs exclusively inside isolated analysis sandboxes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
