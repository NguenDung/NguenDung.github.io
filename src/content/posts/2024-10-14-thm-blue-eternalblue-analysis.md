---
title: "TryHackMe — Blue: EternalBlue (MS17-010) Patch & Defense Analysis"
description: "Defensive breakdown of TryHackMe Blue: identifying legacy SMBv1 exposure (MS17-010), understanding why WannaCry spread so fast, and disabling SMBv1 cleanly."
pubDate: "2024-12-18"
slug: "thm-blue-eternalblue-analysis"
category: "Linux"
series: "tryhackme"
seriesOrder: 6
difficulty: "Intermediate"
tags: ["tryhackme", "networking", "blue-team", "recon", "linux", "nmap"]
officialUrl: "https://tryhackme.com/room/blue"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ TryHackMe's **Blue** room is a classic historical benchmark for good reason: it puts you face-to-face with **MS17-010 (EternalBlue)**, the SMBv1 kernel vulnerability that turned WannaCry and NotPetya into global worm outbreaks. Even years later, analyzing why `srv.sys` broke — and how defenders eradicate SMBv1 across mixed Windows/Linux networks — remains essential blue-team muscle memory.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

## Historical Context: Why MS17-010 Still Matters

Three properties made MS17-010 uniquely devastating in enterprise networks:
- **Zero authentication required:** Exposed port `445/TCP` accepted anonymous SMBv1 session setup and transaction requests.
- **Ring 0 impact:** The flaw lived inside `srv.sys`, Windows' kernel-mode SMBv1 server driver, yielding immediate `NT AUTHORITY\SYSTEM` execution on failure of bounds checks.
- **Flat lateral reach:** Once inside a corporate LAN, SMB `445/TCP` was routinely reachable workstation-to-workstation, letting worms propagate in seconds without phishing or user clicks.

## Safe Lab Recon & Protocol Fingerprinting

In an authorized lab environment like TryHackMe, defenders verify exposure non-destructively using Nmap's SMB protocol discovery and safe check scripts before touching anything else:

```bash
# Inspect negotiated SMB dialects, signing enforcement, and MS17-010 patch state
nmap -Pn -p 445 --script smb-protocols,smb2-security-mode,smb-vuln-ms17-010 10.10.x.x
```

A vulnerable host outputs clear protocol and patch indicators:

```text
PORT    STATE SERVICE
445/tcp open  microsoft-ds
Host script results:
| smb-protocols:
|   dialects:
|     NT LM 0.12 (SMBv1) [dangerous, but default]
|     2.02
|     2.10
| smb2-security-mode:
|   2.10:
|     Message signing enabled but not required
| smb-vuln-ms17-010:
|   VULNERABLE:
|   Remote Code Execution vulnerability in Microsoft SMBv1 servers (ms17-010)
|     State: VULNERABLE
|     IDs:  CVE:CVE-2017-0143
```

Notice `NT LM 0.12 (SMBv1)` listed alongside SMB 2.x dialects. Leaving SMBv1 enabled for backward compatibility lets a client downgrade the connection at handshake time, even on systems that already support SMBv2/v3.

## Inside the srv.sys Protocol Bug

At the protocol layer, **CVE-2017-0144** (EternalBlue) stemmed from how Windows' `srv.sys` converted SMBv1 `FEA` (File Extended Attributes) lists from OS/2 format (`FEALIST`) to NT format (`NTFEALIST`) inside `SrvOs2FeaListSizeToNt` and `SrvOs2FeaListToNt`.

An integer truncation/mismatch between the calculated buffer size (`DWORD` vs `WORD`) caused `srv.sys` to allocate an undersized non-paged kernel pool buffer while continuing to copy oversized attacker-controlled `FEA` entries past the allocation boundary. Because `Transaction2` (`SMB_COM_TRANSACTION2`) and `NT_TRANSACT` subcommands could be chained before authentication completed, the bug gave remote kernel pool corruption over a single TCP connection.

## Layered Remediation: Patching, SMBv1 Removal & Segmentation

Relying on a single control isn't enough; blue teams kill MS17-010 permanently using three stacked layers:

1. **Patch and retire legacy OSes:** Apply Microsoft security update **MS17-010** (e.g., `KB4012212` for Windows 7 / Server 2008 R2) and decommission unsupported Windows releases.
2. **Disable SMBv1 everywhere:** Modern Windows clients and servers should explicitly disable SMBv1 via PowerShell or Group Policy:

```powershell
# Audit current SMB server dialect settings and installed hotfixes
Get-SmbServerConfiguration | Select-Object EnableSMB1Protocol, EnableSMB2Protocol, RequireSecuritySignature
Get-HotFix -Id KB4012212 -ErrorAction SilentlyContinue

# Disable SMBv1 immediately and remove the optional OS feature
Set-SmbServerConfiguration -EnableSMB1Protocol $false -Force
Disable-WindowsOptionalFeature -Online -FeatureName SMB1Protocol -NoRestart
```

3. **Harden Linux/Samba gateways and firewall boundaries:** On Linux file servers running Samba, enforce SMB2+ minimum dialects and drop unsolicited SMB traffic at host/perimeter firewalls:

```bash
# /etc/samba/smb.conf (global section) -> reject SMBv1 / NT1 negotiation
#   server min protocol = SMB2_10
#   client min protocol = SMB2_10
testparm -s | grep -i "min protocol"

# Block external SMBv1/SMB exposure at the host firewall (nftables)
nft add rule inet filter input tcp dport { 139, 445 } ip saddr != 10.20.0.0/24 drop
```

## Detection Engineering & Network Telemetry

Even after patching, SOC teams should monitor packet captures and Zeek/Suricata logs for legacy `NT LM 0.12` negotiations and `SMB_COM_TRANSACTION2` (`0x32`) / `SMB_COM_NT_TRANSACT` (`0xa0`) traffic, which modern SMBv2/v3 workloads never emit:

```bash
# Filter PCAP traffic for suspicious SMBv1 transaction and secondary transaction opcodes
tshark -r lab_capture.pcap -Y "smb.cmd == 0x32 || smb.cmd == 0x33 || smb.cmd == 0xa0" \
  -T fields -e frame.time_relative -e ip.src -e ip.dst -e smb.cmd -e smb.nt_status
```

Any non-zero volume of SMBv1 opcodes on an enterprise VLAN is an immediate signal of either an unretired legacy appliance or active lateral scanning.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
