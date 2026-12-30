---
title: "TryHackMe — Blue: EternalBlue (MS17-010) Patch & Defense Analysis"
description: "Defensive breakdown of TryHackMe Blue: identifying legacy SMBv1 exposure (MS17-010), understanding why WannaCry spread so fast, and disabling SMBv1 cleanly."
pubDate: "2024-10-14"
slug: "thm-blue-eternalblue-analysis"
category: "Linux"
series: "tryhackme"
seriesOrder: 12
difficulty: "Intermediate"
tags: ["tryhackme", "networking", "blue-team", "recon", "linux", "nmap"]
officialUrl: "https://tryhackme.com/room/blue"
comments: true
readingTime: 5
---

Halloo **SuiiKawaii** dessu!! ✨ **Blue** is one of cybersecurity's most iconic historical lab rooms — built around **MS17-010 (EternalBlue)**, the SMBv1 kernel flaw that fueled WannaCry and NotPetya.

![Suisei Protections](/assets/images/protections/sui.gif)

## Detection & Exposure Verification

```bash
# Safely audit whether SMBv1 / MS17-010 exposure exists on an authorized lab host
nmap -p 445 --script smb-protocols,smb-vuln-ms17-010 <LAB_TARGET_IP>
```

## Why This Bug Was Historic — and How Defenders Kill It
- **Root Cause:** Unchecked buffer arithmetic in Windows' legacy `srv.sys` SMBv1 driver allowed remote kernel corruption over port `445/TCP` with zero user interaction.
- **Defense Layer 1 (Patch):** Apply Microsoft security update **MS17-010** (and retire EOL Windows 7 / Server 2008 R2 hosts).
- **Defense Layer 2 (Disable SMBv1):** Turn off SMBv1 completely across all Windows endpoints via PowerShell:
  ```powershell
  Set-SmbServerConfiguration -EnableSMB1Protocol $false -Force
  ```
- **Defense Layer 3 (Network Segmentation):** Block port `445/TCP` at perimeter firewalls and segment internal workstations from servers.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
