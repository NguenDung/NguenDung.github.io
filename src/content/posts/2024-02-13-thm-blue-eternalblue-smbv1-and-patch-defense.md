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
readingTime: 5
---

In 1996, Microsoft shipped the `NT LM 0.12` SMBv1 dialect so Windows workstations could share printers and files across trusting LANs. Two decades later, that legacy C parser was still sitting inside Ring-0 kernel memory (`srv.sys`) on Windows 7 and Server 2008 R2—listening anonymously on `445/tcp` via `IPC$`. That combination is why **MS17-010 (EternalBlue)** turned into WannaCry and NotPetya instead of staying a routine file-server patch. Revisiting TryHackMe's **Blue** room as a defender is really an exercise in understanding how `srv.sys` broke, how to verify exposure safely, and how to strip SMBv1 out of both servers and endpoints.

![Suisei Intro](/assets/images/manpage/suipad.gif)

---

## Anatomy of the `srv.sys` Kernel Pool Overflow

EternalBlue does not touch SMBv2 or SMBv3 (`srv2.sys`); it lives entirely inside the legacy **SMBv1 `srv.sys`** kernel driver. Three bugs chain together before authentication even finishes:

```text
[1] SMB_COM_TRANSACTION2 (OS/2 FEA list)
       │  srv!SrvOs2FeaListSizeToNt truncates DWORD size ──► 16-bit WORD
       ▼
[2] Undersized Non-Paged Pool Buffer
       │  Mixed TRANS2_SECONDARY + NT_TRANSACT_SECONDARY writes past chunk end
       ▼
[3] Adjacent SrvNet Kernel Buffer Header
       │  Overwritten handler / function pointer ──► Ring-0 SYSTEM execution
```

1. **Integer truncation (`SrvOs2FeaListSizeToNt`):** When converting an OS/2 File Extended Attributes (`FEA`) list into an NT `FEA` list inside `SMB_COM_TRANSACTION2`, a `DWORD` length calculation is cast down to a 16-bit `WORD`, allocating a much smaller non-paged kernel pool buffer than the incoming payload requires.
2. **State-machine confusion:** `srv.sys` lets a client begin a `TRANS2` request and follow up with `SMB_COM_NT_TRANSACT_SECONDARY` packets, bypassing bounds checks meant for single-type transactions and writing past the allocated chunk.
3. **Pool grooming:** Careful alignment of `SrvNet` allocations places target structures immediately after the overflowing chunk, overwriting a function pointer in kernel space.

Because all of this runs over an unauthenticated `IPC$` tree connect in Ring 0, any reachable `445/tcp` listener running unpatched SMBv1 becomes wormable without user clicks or stolen credentials.

---

## Safe Verification Without Crashing Legacy Hosts

Before touching an exploit module—or when validating remediation across a fleet—check negotiated SMB dialects and the non-destructive `IPC$` transaction check with Nmap:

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

Under the hood, `smb-vuln-ms17-010` opens an anonymous `IPC$` session and sends a malformed `SMB_COM_TRANSACTION` (`PeekNamedPipe`) with FID `0x0000`. Unpatched Windows hosts respond with `STATUS_INSUFF_SERVER_RESOURCES`, whereas patched systems return `STATUS_ACCESS_DENIED` or `STATUS_INVALID_HANDLE`.

One crucial operational edge case: **never test active MS17-010 shellcode against fragile production boxes, medical devices, or ICS controllers**. Kernel pool layouts shift across service packs, CPU architectures, and available RAM, so mismatched grooming routinely triggers an instant **BSOD (`BAD_POOL_HEADER`)** instead of a clean shell. Checking `NT LM 0.12` in `smb-protocols` is already enough evidence to justify disabling SMBv1. Also note a common scanner quirk: Samba hosts or hardened Windows endpoints with SMBv1 disabled sometimes cause older detection scripts to return ambiguous timeout or `UNKNOWN` states rather than `NOT VULNERABLE`. Pair Nmap probes with local OS-level verification (`Get-SmbServerConfiguration` and `Get-HotFix`) so asset inventories do not rely on a single network check.

Why did SMBv1 survive for so long even on newer Windows 10 and Server 2016 builds before version 1709? Backwards compatibility for legacy network scanners, multi-function printers, and Computer Browser service discovery kept `SMB1Protocol` installed by default until Microsoft finally stopped shipping it on clean installs in 2017. Even today, enabling SMBv1 on a single host to support an old warehouse label printer re-exposes `srv.sys` across every subnet that can reach `445/tcp`.

---

## Eradicating SMBv1 Across Server, Client, and Firewall

Installing **KB4012212 / KB4012215** (or **KB4012598** on legacy systems) patches the `SrvOs2FeaListSizeToNt` bug, yet leaving SMBv1 enabled keeps the entire legacy parser exposed to future bugs. Disable both the SMBv1 server configuration *and* the `mrxsmb10` client driver so the host refuses both inbound and outbound `NT LM 0.12` negotiation:

```powershell
# Inspect current SMB dialects and MS17-010 hotfix status
Get-SmbServerConfiguration | Select-Object EnableSMB1Protocol, EnableSMB2Protocol, RequireSecuritySignature
Get-HotFix -Id KB4012212, KB4012215, KB4012598 -ErrorAction SilentlyContinue

# Disable SMBv1 server, remove optional feature, and unlink the mrxsmb10 client driver
Set-SmbServerConfiguration -EnableSMB1Protocol $false -Force
Disable-WindowsOptionalFeature -Online -FeatureName SMB1Protocol -NoRestart
sc.exe config lanmanworkstation depend= bowser/mrxsmb20/nsi
sc.exe config mrxsmb10 start= disabled
```

Workstations also have almost no legitimate reason to accept inbound `TCP 445` connections from peer workstations. Blocking lateral workstation-to-workstation SMB with Windows Defender Firewall (`New-NetFirewallRule`) stops worm propagation even when an unpatchable legacy NAS or printer on another subnet still speaks SMBv1:

```powershell
# Block inbound peer SMB on client subnets while allowing domain/admin ranges via separate GPO rules
New-NetFirewallRule -DisplayName "Block Inbound Workstation SMB" `
  -Direction Inbound -Protocol TCP -LocalPort 445 -Action Block -Profile Domain,Private
```

---

## Post-Exploitation Forensics and Sensor Signatures

Because EternalBlue executes directly inside Ring 0, automated payloads rarely stop at a single shell. Immediately after isolating or patching a suspected MS17-010 host, inspect common secondary persistence channels: newly created services (`Get-Service`), unexpected members in `Administrators` (`Get-LocalGroupMember Administrators`), scheduled tasks (`Get-ScheduledTask`), and abnormal listeners on `445` or `3389` (`netstat -ano`). Kernel implants such as DoublePulsar hook `srv.sys` dispatch pointers (`SrvTransaction2DispatchTable`) entirely in memory without dropping a binary on disk, which means standard file-hash antivirus scans miss the implant completely—making network telemetry and volatile memory inspection essential for catching initial exploitation.

On the wire, Suricata flags `SMB_COM_TRANSACTION2` (`0x32`) probes carrying anomalous parameter offsets on port `445`:

```text
alert smb any any -> $HOME_NET 445 (msg:"ET EXPLOIT Possible MS17-010 SMBv1 Trans2 Probe"; \
  flow:to_server,established; content:"|ff|SMB|32|"; offset:4; depth:5; \
  content:"|00 00|"; distance:20; within:2; sid:2024218; rev:2;)
```

Meanwhile, a lightweight Zeek script raises an immediate notice whenever any internal endpoint still negotiates `NT LM 0.12`, turning rogue printers and forgotten lab VMs into actionable tickets before an attacker finds them. Pairing that passive sensor notice with periodic internal `nmap --script smb-protocols` sweeps against server VLANs gives defenders two independent signals: one from live East-West traffic and one from active port inventory, ensuring a restored VM snapshot or re-enabled printer driver never silently brings SMBv1 back onto the network.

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
