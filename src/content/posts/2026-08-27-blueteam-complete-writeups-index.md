---
title: "CyberDefenders & SOC — Complete Write-ups Index"
description: "Complete master index of all 44 CyberDefenders & SOC walkthroughs — organized cleanly with difficulty badges, categories, and direct links."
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

Halloo **SuiiKawaii** dessu!! ☄️✨ Welcome to the master index for **blueteam** (blueteam). Every entry below is a curated deep-dive walkthrough covering root-cause mechanics, hands-on verification commands, and production hardening notes.

![Suisei Index](/assets/images/picoctf/suisei-2.gif)

---

## Track Overview

- **Platform:** blueteam
- **Total Deep Write-ups:** **20**
- **Primary Focus:** Forensics · Intermediate
- **Official Portal:** [https://nguendung.github.io](https://nguendung.github.io)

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

1. Work through the **Beginner** labs in order to lock in command-line, protocol, and debugging muscle memory.
2. Tick **✓ Mark Solved** at the top of each post — your progress automatically updates the **Skill Radar** and **Shareable Profile Card** on [/stats/](/stats/) and syncs via Cloudflare D1.
3. Cross-reference related defensive guides in [/playbooks/](/playbooks/) and test encodings/JWTs live inside the **🧰 CTF Toolbox (`Alt+T`)**.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
