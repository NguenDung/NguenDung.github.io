---
title: "CyberDefenders & SOC — Complete Write-ups Index"
description: "Complete master index of all 20 CyberDefenders — CyberDefenders & SOC write-ups — organized with difficulty badges, categories, and direct links."
pubDate: "2026-11-16"
slug: "blueteam-complete-writeups-index"
category: "Forensics"
series: "blueteam"
seriesOrder: -1
isSeriesIndex: true
difficulty: "Intermediate"
tags: ["cyberdefenders", "forensics", "blue-team", "threat-hunting", "sql-injection", "windows-logs", "disk-memory"]
officialUrl: "https://cyberdefenders.org/"
comments: true
readingTime: 3
---

Welcome to the master index for **CyberDefenders — CyberDefenders & SOC** — Blue Team DFIR & SOC investigations: phishing headers, VBA macros, Sysmon, Volatility 3 RAM forensics, Suricata/Zeek PCAP hunting, YARA, and Sigma.

![Suisei Index](/assets/images/wsl/hi.gif)

---

## Track Overview

- **Platform / Track:** CyberDefenders — CyberDefenders & SOC ([Browse interactive track view →](/series/blueteam/))
- **Total Deep Write-ups:** **20**
- **Difficulty Spread:** 4 Beginner · 15 Intermediate · 1 Advanced
- **Domains Covered:** Forensics (20)
- **Official Portal:** [https://cyberdefenders.org/](https://cyberdefenders.org/)

---

## Complete Challenge Directory (20 Write-ups)

| # | Challenge / Topic | Category | Difficulty |
|---:|---|---|---|
| 01 | [CyberDefenders — Phishing Email Header, SPF, DKIM & DMARC Triage](/posts/blueteam-phishing-email-header-and-dmarc-triage/) | Forensics | Beginner |
| 02 | [CyberDefenders — PowerShell ScriptBlock Logging (Event 4104) Investigation](/posts/blueteam-powershell-scriptblock-log-analysis/) | Forensics | Intermediate |
| 03 | [CyberDefenders — Sysmon Process Trees & Lateral Movement Hunting](/posts/blueteam-sysmon-process-tree-and-lateral-hunting/) | Forensics | Intermediate |
| 04 | [CyberDefenders — Detecting C2 Beacons & DNS Tunneling in PCAPs](/posts/blueteam-pcap-c2-beaconing-and-dns-tunneling/) | Forensics | Intermediate |
| 05 | [CyberDefenders — Writing High-Signal YARA Rules for Artifact Classification](/posts/blueteam-yara-rules-for-malware-family-triage/) | Forensics | Intermediate |
| 06 | [CyberDefenders — AWS CloudTrail & IAM Anomaly Investigation](/posts/blueteam-cloudtrail-iam-anomaly-triage/) | Forensics | Intermediate |
| 07 | [CyberDefenders — Email Header Forensics: SPF, DKIM, DMARC & Relay Hops](/posts/blueteam-email-auth-spf-dkim-dmarc-forensics/) | Forensics | Beginner |
| 08 | [CyberDefenders — Volatility 3 RAM Forensics: Hunting Process Injection (`malfind`)](/posts/blueteam-volatility3-process-injection-hunting/) | Forensics | Advanced |
| 09 | [CyberDefenders — Linux Incident Triage: `auditd`, SSH Keys & Systemd Persistence](/posts/blueteam-linux-auditd-and-persistence-triage/) | Forensics | Intermediate |
| 10 | [CyberDefenders — Malicious Office Document Triage with `olevba` & `mraptor`](/posts/blueteam-office-macro-oletools-static-triage/) | Forensics | Intermediate |
| 11 | [CyberDefenders — Reveal: Hunting Suspicious DLL Loads in Volatility 3](/posts/cd-reveal-volatility3-dll-injection-triage/) | Forensics | Beginner |
| 12 | [CyberDefenders — DumpMe: Correlating Parent-Child Processes in Memory](/posts/cd-dumpme-memory-credentials-and-process-tree/) | Forensics | Intermediate |
| 13 | [CyberDefenders — HawkEye: Reconstructing SMTP/HTTP Delivery in PCAPs](/posts/cd-hawkeye-pcap-email-and-malware-delivery/) | Forensics | Intermediate |
| 14 | [CyberDefenders — BankingTroubles: Hunting Self-Signed Certs & JA3 Fingerprints](/posts/cd-bankingtroubles-tls-ja3-and-cert-anomalies/) | Forensics | Intermediate |
| 15 | [CyberDefenders — Ransomware Triage: Detecting vssadmin & Mass Encryption](/posts/cd-ransomware-triage-shadow-copy-and-sysmon/) | Forensics | Intermediate |
| 16 | [CyberDefenders — Detecting Credential Access: Sysmon Event ID 10 & PPL](/posts/cd-lsass-access-detection-sysmon-event-10/) | Forensics | Intermediate |
| 17 | [CyberDefenders — Hunting Windows Persistence: WMI Subscriptions & Tasks](/posts/cd-wmi-and-scheduled-task-persistence-hunting/) | Forensics | Intermediate |
| 18 | [CyberDefenders — Cloud SOC: Triaging Suspicious AWS CloudTrail Activity](/posts/cd-aws-cloudtrail-iam-anomaly-investigation/) | Forensics | Intermediate |
| 19 | [CyberDefenders — Browser Forensics: Triaging Chrome/Edge SQLite Artifacts](/posts/cd-browser-forensics-sqlite-history-and-downloads/) | Forensics | Beginner |
| 20 | [CyberDefenders — Windows Execution Artifacts: Prefetch, Amcache & Shimcache](/posts/cd-prefetch-amcache-and-shimcache-execution-proof/) | Forensics | Intermediate |

---

## Suggested Study Flow

1. Start with the **Beginner** write-ups to lock in protocol, CLI, and triage habits before tackling **Intermediate** and **Advanced** challenges.
2. Click **✓ Mark Solved** (or open **📖 Focus** mode for distraction-free reading) at the top of any article — your progress updates the live **Skill Radar** and **Profile Card** on [/stats/](/stats/) and syncs across devices via Cloudflare D1.
3. Pair these walkthroughs with the deep defensive architecture guides in [/playbooks/](/playbooks/), or hit `Ctrl + K` anytime to jump straight to any challenge, tag, or track.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/re/sui.gif)
