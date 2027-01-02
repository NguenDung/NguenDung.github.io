---
title: "TryHackMe — Blue: Disabling SMBv1 & Detecting MS17-010 Lateral Movement"
description: "Why legacy SMBv1 enabled wormable kernel RCE (EternalBlue) and how to verify SMBv1 removal and detect anomalous SMB probes."
pubDate: "2024-03-27"
slug: "thm-blue-eternalblue-smbv1-and-patch-defense"
category: "Forensics"
series: "tryhackme"
seriesOrder: 14
difficulty: "Beginner"
tags: ["tryhackme","networking","blue-team","windows-logs","nmap"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ TryHackMe's **Blue** revisits one of the most consequential vulnerabilities in enterprise history: **MS17-010 (EternalBlue)** against an unpatched Windows 7 SP1 host. Beyond getting the shell in the lab, understanding *why* SMBv1 (`NT LM 0.12`) allowed wormable kernel-mode code execution—and how to verify SMBv1 eradication and spot probe traffic on the wire—is essential defensive telemetry.

![Suisei Intro](/assets/images/manpage/suipad.gif)

---

## Incident Profile: Why MS17-010 Was Wormable

EternalBlue combined two deadly properties: it required **no valid credentials** (reaching `IPC$` anonymously during protocol negotiation), and it executed inside **Ring 0 (`srv.sys`)** rather than user space. That meant a single exposed TCP `445` port allowed WannaCry and NotPetya to jump directly from host to host across flat internal networks without user interaction. Even years after Microsoft's emergency March 2017 patches—including out-of-band updates for end-of-life Windows XP and Server 2003—MS17-010 still appears in internal penetration tests wherever legacy lab VMs, medical equipment, or manufacturing controllers remain unpatched on shared subnets.

---

## Non-Invasive Exposure Verification in the Lab

During a vulnerability assessment or lab verification, defenders check whether SMBv1 is still negotiated and whether the `IPC$` transaction check indicates missing MS17-010 patches using Nmap NSE scripts—without sending crash-inducing shellcode:

```bash
$ nmap -p 445 --script smb-protocols,smb-vuln-ms17-010 10.10.77.203
PORT    STATE SERVICE
445/tcp open  microsoft-ds
Host script results:
| smb-protocols:
|   dialects:
|     NT LM 0.12 (SMBv1) [dangerous, but default]
|     2.02
|     2.10
| smb-vuln-ms17-010:
|   VULNERABLE:
|   Remote Code Execution vulnerability in Microsoft SMBv1 servers (ms17-010)
|     State: VULNERABLE
|     IDs:  CVE:CVE-2017-0143
```

Seeing `NT LM 0.12 (SMBv1)` in the dialect list is already a compliance failure. The `smb-vuln-ms17-010` probe safely sends an unauthenticated `SMB_COM_TRANSACTION` (`PeekNamedPipe`) request to `IPC$` and checks whether the server returns `STATUS_INSUFF_SERVER_RESOURCES` (unpatched) versus `STATUS_ACCESS_DENIED` or `STATUS_INVALID_HANDLE` (patched).

---

## Inside the `srv.sys` Kernel Pool Overflow

Why did disabling SMBv1 neutralize EternalBlue even on hosts awaiting reboot or patch windows? The flaw resides strictly in the legacy **SMBv1 `srv.sys`** driver—not SMBv2 or SMBv3:

1. **Integer truncation in `srv!SrvOs2FeaListSizeToNt`:** When translating an OS/2 File Extended Attributes (`FEA`) list into an NT `FEA` list inside `SMB_COM_TRANSACTION2` (`TRANS2_SESSION_SETUP`), a `DWORD` size calculation is erroneously truncated into a `WORD` (`16-bit`), under-allocating the non-paged kernel pool buffer.
2. **Mixed `Trans2` / `NT_Trans` state machine confusion:** The driver permits switching mid-transaction between `SMB_COM_TRANSACTION2_SECONDARY` and `SMB_COM_NT_TRANSACT_SECONDARY`, writing far more bytes into the undersized pool chunk than allocated.
3. **Heap grooming to `SYSTEM`:** Careful alignment of `SrvNet` non-paged pool allocations overwrites function pointers in adjacent kernel structures, yielding Ring-0 code execution.

---

## Eradicating SMBv1 & Segmenting TCP `445`

Patching via **KB4012212 / KB4012215** closes the specific `srv.sys` bug, but **removing SMBv1 entirely** eliminates the whole legacy parser class. Check both server settings and the SMBv1 client driver (`mrxsmb10`) via PowerShell:

```powershell
# Inspect SMBv1 server state, hotfix status, and disable SMBv1 server + client driver
Get-SmbServerConfiguration | Select-Object EnableSMB1Protocol, EnableSMB2Protocol, RequireSecuritySignature
Get-HotFix -Id KB4012212, KB4012215, KB4012598 -ErrorAction SilentlyContinue

Set-SmbServerConfiguration -EnableSMB1Protocol $false -Force
Disable-WindowsOptionalFeature -Online -FeatureName SMB1Protocol -NoRestart
sc.exe config lanmanworkstation depend= bowser/mrxsmb20/nsi
sc.exe config mrxsmb10 start= disabled
```

At the host firewall layer, block peer-to-peer workstation SMB (`TCP 445`) so lateral scanning cannot traverse client subnets even if an unpatched printer or legacy NAS appliance still speaks SMBv1. Workstations rarely have any legitimate reason to accept inbound SMB connections from other workstations; restricting inbound `445` exclusively to managed administrative jump hosts and patch infrastructure shrinks the worm propagation graph dramatically.

Equally important for incident responders is checking for secondary persistence immediately after remediating an MS17-010 host. Because EternalBlue yields `SYSTEM` execution directly in kernel memory, automated payloads frequently follow up by enabling SMB/RDP backdoors, creating hidden local administrators, or implanting kernel implants such as DoublePulsar—so verifying SMBv1 removal must always be paired with driver, service, and scheduled-task forensics.

---

## Network Telemetry: Suricata & Zeek Detection Signatures

Forensics and SOC teams need immediate alerting whenever SMBv1 (`NT LM 0.12`) negotiation or malformed `Trans2` packets cross internal sensors. A lightweight Suricata rule catches anomalous `SMB_COM_TRANSACTION2` (`0x32`) requests carrying suspiciously large `FEA` parameters on TCP `445`:

```text
alert smb any any -> $HOME_NET 445 (msg:"ET EXPLOIT Possible MS17-010 SMBv1 Trans2 Probe"; \
  flow:to_server,established; content:"|ff|SMB|32|"; offset:4; depth:5; \
  content:"|00 00|"; distance:20; within:2; sid:2024218; rev:2;)
```

Likewise, in Zeek, inspect `smb_mapping.log` or trigger a notice whenever any host successfully negotiates the deprecated `NT LM 0.12` dialect:

```zeek
event smb1_negotiate_response(c: connection, hdr: SMB1::Header, dialect: string) {
    if (dialect == "NT LM 0.12") {
        NOTICE([$note=SMB::Deprecated_SMBv1_Negotiated,
                $msg=fmt("Legacy SMBv1 dialect negotiated between %s and %s", c$id$orig_h, c$id$resp_h),
                $conn=c]);
    }
}
```

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/automation/sui.gif)
