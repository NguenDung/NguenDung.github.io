---
title: "HTB Retired — Legacy (SMB Signing & Windows Patch Hygiene)"
description: "Defensive analysis of HTB retired box Legacy: auditing exposed legacy Windows SMB services (MS08-067 / MS17-010) and applying modern network segmentation."
pubDate: "2025-03-14"
slug: "htb-retired-legacy"
category: "Linux"
series: "hackthebox"
seriesOrder: 7
difficulty: "Intermediate"
tags: ["hackthebox", "networking", "blue-team", "recon", "linux", "nmap"]
officialUrl: "https://app.hackthebox.com/machines/Legacy"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Legacy** demonstrates why keeping End-of-Life (EOL) Windows XP hosts reachable over port `445/TCP` is one of the highest-risk findings in any internal security assessment.

![Suisei Protections](/assets/images/protections/sui.gif)

## Exposure Analysis

```bash
# Audit SMB dialects, OS banner, and signing posture in your HTB lab
nmap -p 139,445 --script smb-os-discovery,smb-security-mode <TARGET_IP>
```

- **Key Finding:** The host runs unpatched Windows XP SP3 with SMB signing disabled and both historical **MS08-067** and **MS17-010** attack surfaces exposed on `445/TCP`.
- **Compensating Controls (when legacy hardware can't be replaced overnight):**
  1. Place EOL devices inside an isolated VLAN with strict firewall ACLs blocking `139`/`445`.
  2. Disable SMBv1 everywhere and monitor anomalous lateral SMB connections with IDS/Zeek.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
