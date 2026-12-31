---
title: "CyberDefenders & SOC — Complete Write-ups Index"
description: "Complete master index of all 44 CyberDefenders & SOC walkthroughs — organized cleanly with difficulty badges, categories, and direct links."
pubDate: "2026-08-27"
slug: "blueteam-complete-writeups-index"
category: "Forensics"
series: "blueteam"
seriesOrder: -1
isSeriesIndex: true
difficulty: "Intermediate"
tags: ["cyberdefenders", "forensics", "blue-team", "threat-hunting", "sql-injection", "windows-logs", "disk-memory"]
officialUrl: "https://cyberdefenders.org/"
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Welcome to the complete, up-to-date directory for all **44** CyberDefenders & SOC write-ups. Every entry below is linked directly and grouped cleanly for fast study and review.

![Suisei Hub](/assets/images/picoctf/suisei-7.gif)

---

- **Total entries indexed:** **44** write-ups
- **Track archive page:** [Browse in Series View](/series/blueteam/)
- **Updated:** Synced across the full **1,000-post** 2023–2026 blog archive

## Forensics (43)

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
| 22 | [CyberDefenders — Reveal: Hunting Suspicious DLL Loads in Volatility 3](/posts/cd-reveal-volatility3-dll-injection-triage/) | Beginner | `#cyberdefenders` `#forensics` `#volatility` `#blue-team` |
| 23 | [CyberDefenders — GrabThePhisher: Investigating Phishing Kit Artifacts](/posts/cd-grabthephisher-phishing-kit-and-log-analysis/) | Beginner | `#cyberdefenders` `#forensics` `#phishing` `#threat-hunting` |
| 24 | [CyberDefenders — DumpMe: Correlating Parent-Child Processes in Memory](/posts/cd-dumpme-memory-credentials-and-process-tree/) | Intermediate | `#cyberdefenders` `#forensics` `#volatility` `#disk-memory` |
| 25 | [CyberDefenders — Insider: Linux Disk Forensics, Auth Logs & Bash History](/posts/cd-insider-linux-disk-timeline-and-bash-history/) | Beginner | `#cyberdefenders` `#forensics` `#disk-memory` `#linux` |
| 26 | [CyberDefenders — HawkEye: Reconstructing SMTP/HTTP Delivery in PCAPs](/posts/cd-hawkeye-pcap-email-and-malware-delivery/) | Intermediate | `#cyberdefenders` `#forensics` `#wireshark` `#phishing` |
| 27 | [CyberDefenders — PacketMaze: Detecting DNS Tunneling & C2 Patterns in PCAP](/posts/cd-packetmaze-suricata-alerts-and-dns-tunneling/) | Intermediate | `#cyberdefenders` `#forensics` `#wireshark` `#threat-hunting` |
| 28 | [CyberDefenders — BankingTroubles: Hunting Self-Signed Certs & JA3 Fingerprints](/posts/cd-bankingtroubles-tls-ja3-and-cert-anomalies/) | Intermediate | `#cyberdefenders` `#forensics` `#wireshark` `#blue-team` |
| 29 | [CyberDefenders — QRadar101: SIEM Offense Triage & Log Source Correlation](/posts/cd-qradar101-siem-offense-correlation-workflow/) | Beginner | `#cyberdefenders` `#forensics` `#blue-team` `#threat-hunting` |
| 30 | [CyberDefenders — Ransomware Triage: Detecting vssadmin & Mass Encryption](/posts/cd-ransomware-triage-shadow-copy-and-sysmon/) | Intermediate | `#cyberdefenders` `#forensics` `#sysmon` `#windows-logs` |
| 31 | [CyberDefenders — Hunting Kerberoasting: Windows Event 4769 RC4 Anomalies](/posts/cd-kerberoasting-detection-event-4769-rc4/) | Intermediate | `#cyberdefenders` `#forensics` `#active-directory` `#windows-logs` |
| 32 | [CyberDefenders — Detecting C2 Beacons: Inter-Arrival Jitter & URI Patterns](/posts/cd-cobalt-strike-beacon-pcap-and-malleable-c2/) | Advanced | `#cyberdefenders` `#forensics` `#wireshark` `#threat-hunting` |
| 33 | [CyberDefenders — Detecting Credential Access: Sysmon Event ID 10 & PPL](/posts/cd-lsass-access-detection-sysmon-event-10/) | Intermediate | `#cyberdefenders` `#forensics` `#sysmon` `#blue-team` |
| 34 | [CyberDefenders — PowerShell Forensics: Event ID 4104 & Constrained Mode](/posts/cd-powershell-scriptblock-4104-deobfuscation/) | Intermediate | `#cyberdefenders` `#forensics` `#windows-logs` `#blue-team` |
| 35 | [CyberDefenders — Hunting Windows Persistence: WMI Subscriptions & Tasks](/posts/cd-wmi-and-scheduled-task-persistence-hunting/) | Intermediate | `#cyberdefenders` `#forensics` `#windows-logs` `#sysmon` |
| 36 | [CyberDefenders — Linux Threat Hunting: Auditd Rules & eBPF Process Trees](/posts/cd-linux-auditd-and-ebpf-execve-monitoring/) | Intermediate | `#cyberdefenders` `#forensics` `#ebpf` `#sysmon` |
| 37 | [CyberDefenders — Cloud SOC: Triaging Suspicious AWS CloudTrail Activity](/posts/cd-aws-cloudtrail-iam-anomaly-investigation/) | Intermediate | `#cyberdefenders` `#forensics` `#aws` `#cloud-security` |
| 38 | [CyberDefenders — Malicious Document Triage: olevba, mraptor & Metadata](/posts/cd-office-macro-and-oletools-static-triage/) | Beginner | `#cyberdefenders` `#forensics` `#phishing` `#yara` |
| 39 | [CyberDefenders — Browser Forensics: Triaging Chrome/Edge SQLite Artifacts](/posts/cd-browser-forensics-sqlite-history-and-downloads/) | Beginner | `#cyberdefenders` `#forensics` `#disk-memory` `#threat-hunting` |
| 40 | [CyberDefenders — NTFS Forensics: $MFT, $UsnJrnl & Timestomping Detection](/posts/cd-windows-mft-and-usn-journal-timeline/) | Advanced | `#cyberdefenders` `#forensics` `#disk-memory` `#windows-logs` |
| 41 | [CyberDefenders — Windows Execution Artifacts: Prefetch, Amcache & Shimcache](/posts/cd-prefetch-amcache-and-shimcache-execution-proof/) | Intermediate | `#cyberdefenders` `#forensics` `#disk-memory` `#windows-logs` |
| 42 | [CyberDefenders — Detection-as-Code: Testing Sigma Rules Across KQL & SPL](/posts/cd-sigma-to-kql-and-spl-detection-pipeline/) | Intermediate | `#cyberdefenders` `#forensics` `#sigma` `#cicd-security` |
| 43 | [CyberDefenders — SOC Engineering: Reducing Alert Fatigue with Context Enrichment](/posts/cd-soc-playbook-alert-triage-and-false-positives/) | Beginner | `#cyberdefenders` `#forensics` `#blue-team` `#sigma` |

## Linux (1)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [CyberDefenders — Linux Incident Response & Persistence Triage Checklist](/posts/blueteam-linux-incident-response-and-persistence/) | Intermediate | `#cyberdefenders` `#blue-team` `#linux` `#forensics` |

---

## Thanks for reading!

Bookmark this index and check off challenges with **✓ Solved** as you work through the track — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
