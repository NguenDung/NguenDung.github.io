---
title: "CyberDefenders & SOC — Complete Blue Team Investigations Index"
description: "Complete master index of all 22 CyberDefenders & SOC walkthroughs — organized cleanly with difficulty badges, categories, and direct links."
pubDate: "2026-08-27"
slug: "blueteam-complete-writeups-index"
category: "Forensics"
series: "blueteam"
seriesOrder: -1
isSeriesIndex: true
difficulty: "Intermediate"
tags: ["cyberdefenders","blue-team","forensics","threat-hunting","sigma","sql-injection","volatility"]
officialUrl: "https://cyberdefenders.org/"
comments: true
readingTime: 3
---

Hello again — **SuiiKawaii** here! 👋✨ Welcome to the complete, up-to-date directory for all **22** CyberDefenders & SOC write-ups. Every entry below is linked directly and grouped cleanly for fast study and review.

![Suisei Hub](/assets/images/picoctf/suisei-1.gif)

---

- **Total entries indexed:** **22** write-ups
- **Track archive page:** [Browse in Series View](/series/blueteam/)
- **Updated:** Synced across the full **500-post** 2023–2026 blog archive

## Forensics (21)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [CyberDefenders — Phishing Email Header, SPF, DKIM & DMARC Triage](/posts/blueteam-phishing-email-header-and-dmarc-triage/) | Beginner | `#cyberdefenders` `#blue-team` `#phishing` `#forensics` |
| 2 | [CyberDefenders — Static Inspection of Suspicious Office Macros & OOXML](/posts/blueteam-office-macro-and-vba-static-triage/) | Intermediate | `#cyberdefenders` `#blue-team` `#forensics` `#phishing` |
| 3 | [CyberDefenders — PowerShell ScriptBlock Logging (Event 4104) Investigation](/posts/blueteam-powershell-scriptblock-log-analysis/) | Intermediate | `#cyberdefenders` `#blue-team` `#windows-logs` `#sigma` |
| 4 | [CyberDefenders — Windows Event Logs (4624, 4625, 4688, 7045) Investigation](/posts/blueteam-windows-security-event-logs-triage/) | Beginner | `#cyberdefenders` `#blue-team` `#windows-logs` `#forensics` |
| 5 | [CyberDefenders — Sysmon Process Trees & Lateral Movement Hunting](/posts/blueteam-sysmon-process-tree-and-lateral-hunting/) | Intermediate | `#cyberdefenders` `#blue-team` `#sysmon` `#windows-logs` |
| 6 | [CyberDefenders — Volatility 3 RAM Forensics & Injected Code Detection](/posts/blueteam-volatility3-ram-and-hollowing-triage/) | Intermediate | `#cyberdefenders` `#blue-team` `#volatility` `#disk-memory` |
| 7 | [CyberDefenders — Detecting C2 Beacons & DNS Tunneling in PCAPs](/posts/blueteam-pcap-c2-beaconing-and-dns-tunneling/) | Intermediate | `#cyberdefenders` `#blue-team` `#wireshark` `#networking` |
| 8 | [CyberDefenders — Network Threat Hunting with Zeek Logs & Suricata Rules](/posts/blueteam-suricata-and-zeek-network-hunting/) | Intermediate | `#cyberdefenders` `#blue-team` `#networking` `#wireshark` |
| 9 | [CyberDefenders — Writing High-Signal YARA Rules for Artifact Classification](/posts/blueteam-yara-rules-for-malware-family-triage/) | Intermediate | `#cyberdefenders` `#blue-team` `#yara` `#forensics` |
| 10 | [CyberDefenders — Sigma Detection Engineering & MITRE ATT&CK Mapping](/posts/blueteam-sigma-detection-engineering-and-mitre/) | Intermediate | `#cyberdefenders` `#blue-team` `#sigma` `#sysmon` |
| 11 | [CyberDefenders — AWS CloudTrail & IAM Anomaly Investigation](/posts/blueteam-cloudtrail-iam-anomaly-triage/) | Intermediate | `#cyberdefenders` `#blue-team` `#cloud-security` `#threat-hunting` |
| 12 | [CyberDefenders — Incident Containment & Forensic Timeline Reconstruction](/posts/blueteam-ransomware-containment-and-timeline/) | Advanced | `#cyberdefenders` `#blue-team` `#forensics` `#threat-hunting` |
| 13 | [CyberDefenders — Email Header Forensics: SPF, DKIM, DMARC & Relay Hops](/posts/blueteam-email-auth-spf-dkim-dmarc-forensics/) | Beginner | `#cyberdefenders` `#blue-team` `#phishing` `#forensics` |
| 14 | [CyberDefenders — Zeek Network Hunting: Correlating `conn`, `dns`, `http` & `ssl`](/posts/blueteam-zeek-http-dns-ssl-log-hunting/) | Intermediate | `#cyberdefenders` `#blue-team` `#threat-hunting` `#wireshark` |
| 15 | [CyberDefenders — Volatility 3 RAM Forensics: Hunting Process Injection (`malfind`)](/posts/blueteam-volatility3-process-injection-hunting/) | Advanced | `#cyberdefenders` `#forensics` `#volatility` `#disk-memory` |
| 16 | [CyberDefenders — Apache/Nginx Log Investigation: Spotting SQLi & Webshells](/posts/blueteam-web-access-log-webshell-and-sqli-hunt/) | Beginner | `#cyberdefenders` `#blue-team` `#web` `#threat-hunting` |
| 17 | [CyberDefenders — Linux Incident Triage: `auditd`, SSH Keys & Systemd Persistence](/posts/blueteam-linux-auditd-and-persistence-triage/) | Intermediate | `#cyberdefenders` `#blue-team` `#linux` `#sysmon` |
| 18 | [CyberDefenders — PowerShell Script Block Logging (EID 4104) & Deobfuscation](/posts/blueteam-powershell-deobfuscation-and-amsi-logs/) | Intermediate | `#cyberdefenders` `#blue-team` `#windows-logs` `#yara` |
| 19 | [CyberDefenders — Malicious Office Document Triage with `olevba` & `mraptor`](/posts/blueteam-office-macro-oletools-static-triage/) | Intermediate | `#cyberdefenders` `#forensics` `#phishing` `#yara` |
| 20 | [CyberDefenders — Writing Low-Noise Sigma Rules for Living-off-the-Land (LOLBins)](/posts/blueteam-sigma-rule-engineering-and-false-positives/) | Intermediate | `#cyberdefenders` `#sigma` `#blue-team` `#threat-hunting` |
| 21 | [CyberDefenders — Fast Windows Artifact Triage with KAPE, Prefetch & Amcache](/posts/blueteam-ransomware-incident-timeline-and-kape/) | Advanced | `#cyberdefenders` `#forensics` `#disk-memory` `#windows-logs` |

## Linux (1)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [CyberDefenders — Linux Incident Response & Persistence Triage Checklist](/posts/blueteam-linux-incident-response-and-persistence/) | Intermediate | `#cyberdefenders` `#blue-team` `#linux` `#forensics` |

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
