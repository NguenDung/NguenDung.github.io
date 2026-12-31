---
title: "HTB Retired — Legacy (SMB Signing & Windows Patch Hygiene)"
description: "Defensive analysis of HTB retired box Legacy: auditing exposed legacy Windows SMB services (MS08-067 / MS17-010) and applying modern network segmentation."
pubDate: "2025-04-27"
slug: "htb-retired-legacy"
category: "Linux"
series: "hackthebox"
seriesOrder: 4
difficulty: "Intermediate"
tags: ["hackthebox", "networking", "blue-team", "recon", "linux", "nmap"]
officialUrl: "https://app.hackthebox.com/machines/Legacy"
comments: true
readingTime: 4
---

Halloo — **SuiiKawaii** here! 💙✨ Today we're revisiting **HTB Retired — Legacy**, one of Hack The Box's earliest Windows boxes, to unpack why unpatched **SMBv1** and missing **SMB signing** remain devastating on internal networks—and how defenders contain End-of-Life (EOL) hosts when an immediate OS upgrade isn't possible.

![Suisei Recon](/assets/images/picoctf/suisei-5.gif)

---

## Machine Context & Attack Surface

Legacy runs **Windows XP SP3**, an operating system that reached end of extended support in April 2014. On an internal corporate or industrial (OT/ICS) network, a single forgotten Windows XP host listening on `139/TCP` and `445/TCP` acts as a high-blast-radius pivot point. Unlike modern Windows releases that negotiate SMBv3 with AES encryption and block legacy dialects by default, XP SP3 only speaks **SMBv1 (`NT LM 0.12`)** and ships with SMB signing disabled on client/server communications unless explicitly enforced by Group Policy.

---

## Enumerating SMB Dialects & Signing Posture

In a lab or authorized internal audit, passive discovery and targeted NSE scripts confirm the exact SMB dialect and signing requirements without sending destructive traffic:

```bash
$ nmap -sV -p 139,445 --script smb-os-discovery,smb-security-mode,smb-protocols 10.10.10.4
PORT    STATE SERVICE      VERSION
139/TCP open  netbios-ssn  Microsoft Windows netbios-ssn
445/TCP open  microsoft-ds Windows XP microsoft-ds
Host script results:
| smb-os-discovery:
|   OS: Windows XP (Windows 2000 LAN Manager)
|   Computer name: legacy
|_  System time: 2025-04-27T11:04:19+00:00
| smb-protocols:
|   dialects:
|     NT LM 0.12 (SMBv1) [dangerous, but default]
| smb-security-mode:
|   authentication_level: user
|   challenge_response: supported
|_  message_signing: disabled (dangerous, but default)
```

Two lines jump out immediately:
1. **`NT LM 0.12 (SMBv1)`** is the sole supported dialect, leaving the host exposed to pre-authentication kernel and RPC memory corruption bugs.
2. **`message_signing: disabled`** allows NTLM relay attacks where an attacker intercepts SMB authentication from clients and relays it cleanly without cryptographic integrity checks.

---

## Understanding MS08-067 & MS17-010 at the Protocol Level

Legacy famously exposes two historic remote code execution surfaces over `445/TCP`:

- **MS08-067 (`netapi32.dll` / Server Service):** Triggered via an RPC call over the `\browser` or `\srvsvc` named pipe to `NetpwPathCanonicalize()`. Improper pointer arithmetic when canonicalizing consecutive `..\` sequences overflows a stack buffer in the Server service, which runs as `NT AUTHORITY\SYSTEM`.
- **MS17-010 (`srv.sys` SMBv1 Kernel Driver):** Triggered inside `SrvOs2FeaListToNt()` when converting OS/2 Extended Attribute (`FEA`) lists during `SMB_COM_TRANSACTION2` requests. A type-casting mismatch between 16-bit and 32-bit length fields causes an out-of-bounds write into adjacent kernel non-paged pool memory.

Both flaws require zero valid domain credentials when anonymous `IPC$` session setup or null named-pipe access is reachable—which is why lateral worm propagation (Conficker in 2008, WannaCry/NotPetya in 2017) spread across entire flat subnets within minutes.

---

## Hardening SMB Signing, Disabling SMBv1 & Network Containment

For supported Windows hosts, disable SMBv1 completely and require SMB signing across servers and workstations:

```powershell
# Supported Windows hosts: disable SMBv1 and enforce signing
Set-SmbServerConfiguration -EnableSMB1Protocol $false -RequireSecuritySignature $true -Force
Set-SmbClientConfiguration -RequireSecuritySignature $true -Force
```

When Linux hosts expose Samba file shares on the same subnet, enforce equivalent minimums in `/etc/samba/smb.conf`:

```ini
[global]
   server min protocol = SMB2_10
   server signing = mandatory
   smb encrypt = desired
   ntlm auth = ntlmv2-only
```

What if the legacy Windows XP host runs specialized factory equipment or medical hardware that literally cannot be upgraded or patched? Then **network isolation is your primary control**:

```bash
# Linux gateway / firewall nftables rule isolating an EOL host VLAN (10.10.50.0/24)
# Permit only explicit management/telemetry flows; drop SMB lateral movement
nft add rule inet filter forward ip saddr 10.10.50.0/24 tcp dport { 139, 445 } drop
nft add rule inet filter forward ip daddr 10.10.50.0/24 ip saddr != 10.10.99.10 tcp dport { 139, 445 } drop
```

---

## Network Telemetry & Key Takeaways

- **Detect SMBv1 negotiations:** Monitor Zeek `smb1` logs or Suricata alerts for `NT LM 0.12` protocol negotiations—on modern networks, any SMBv1 traffic is an immediate anomaly.
- **Watch `IPC$` named-pipe sweeps:** Alert on unauthenticated clients connecting to `\srvsvc`, `\browser`, or sending oversized `TRANS2` requests across internal segments.
- **Eliminate flat `445/TCP` reachability:** Even fully patched endpoints should not accept inbound SMB from general workstation VLANs or untrusted jump boxes.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
