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
readingTime: 6
---

Almost a decade after WannaCry and NotPetya tore across corporate and hospital networks, port `445/TCP` still shows up in internal penetration tests, lab subnets, and forgotten OT segments. TryHackMe's **Blue** room puts a classic unpatched Windows 7 host on the wire so you can inspect **MS17-010 (EternalBlue)** up close—not just as a one-click Metasploit target, but as a textbook lesson in why a single integer-width bug inside a 1990s compatibility routine turned flat LAN trust into a global worm outage.

![Suisei Intro](/assets/images/manpage/suipad.gif)

## Dialect Negotiation and Why SMBv1 Keeps Surviving

Most modern Windows and Samba deployments already support SMB 2.1 or SMB 3.x, complete with pre-authentication integrity checks and AES encryption. The catch is backward-compatible dialect negotiation. When a client initiates a connection on `445/TCP`, it sends an `SMB_COM_NEGOTIATE` packet listing proposed dialect strings. If the server still advertises `NT LM 0.12` (SMBv1), any unauthenticated peer can explicitly select that legacy dialect before signing or modern SMBv2 framing ever takes effect.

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

Notice two things here. First, `NT LM 0.12` sits right above `2.02` and `2.10`—leaving SMBv1 enabled for one legacy copier or aging file share exposes the entire host. Second, `smb2-security-mode` reports `Message signing enabled but not required`, which leaves SMBv2 sessions vulnerable to NTLM relay if an attacker sits on the same broadcast segment. Finally, `smb-vuln-ms17-010` does not trigger the exploit to test for the bug: it connects anonymously to the `IPC$` share and sends a malformed `PeekNamedPipe` transaction request (`FID = 0`). Patched `srv.sys` rejects it with `STATUS_ACCESS_DENIED` or `STATUS_INVALID_HANDLE`, whereas an unpatched kernel returns `STATUS_INSUFF_SERVER_RESOURCES` (`0xC0000205`), allowing safe fingerprinting without crashing the kernel pool.

## Inside srv.sys: The FEALIST Width Mismatch (CVE-2017-0144)

Three properties made MS17-010 uniquely devastating in enterprise environments:
- **Zero authentication required:** Exposed `445/TCP` accepted anonymous SMBv1 session setup and `IPC$` transaction requests by default.
- **Ring 0 execution:** `srv.sys` runs inside the Windows kernel (`NT AUTHORITY\SYSTEM`), so pool corruption skips user-mode sandboxes entirely.
- **Flat lateral reach:** Workstation-to-workstation `445/TCP` reachability meant worms needed zero phishing or user interaction to jump across subnets.

At the protocol layer, **CVE-2017-0144** (the core EternalBlue primitive among the six flaws patched in MS17-010) lived inside how `srv.sys` translated OS/2 File Extended Attribute lists (`FEALIST`) into Windows NT format (`NTFEALIST`) inside `SrvOs2FeaListSizeToNt` and `SrvOs2FeaListToNt`.

In the OS/2 `FEALIST` structure, `cbList` is a 32-bit `DWORD` specifying the total byte length of the attribute list. When `SrvOs2FeaListSizeToNt` computes how much space the converted `NTFEALIST` will need—accounting for 32-bit alignment padding and slightly larger per-entry headers—the routine writes the calculated size back using a **16-bit `WORD` truncation** on `cbList` while leaving the upper 16 bits intact or miscalculated:

```text
Attacker SMBv1 Packets (pre-auth over 445/TCP)
  SMB_COM_NT_TRANSACT + chained SMB_COM_TRANSACTION2_SECONDARY
         │
         ▼  Oversized OS/2 FEALIST (cbList > 0xFFFF)
┌──────────────────────────────────────────────────────────┐
│ SrvOs2FeaListSizeToNt()                                  │
│  • Computes expanded NTFEALIST size in DWORD             │
│  • Truncates/writes lower WORD back into FEALIST->cbList │
└──────────────────────────┬───────────────────────────────┘
                           ▼  Undersized allocation size
┌──────────────────────────────────────────────────────────┐
│ ExAllocatePoolWithTag()  [Non-Paged Kernel Pool]         │
│  • Allocates small chunk based on corrupted size         │
└──────────────────────────┬───────────────────────────────┘
                           ▼  SrvOs2FeaListToNt() copies full list
┌───────────────────────┬──────────────────────────────────┐
│ Allocated FEA Chunk   │ Adjacent Pool Chunk (SRVNET hdr) │
│ [███████████████████] │ [OVERWRITTEN POINTERS / PAYLOAD] │
└───────────────────────┴──────────────────────────────────┘
```

Because `SrvOs2FeaListToNt` iterates through the original `FEALIST` bounds rather than the truncated allocation size, it copies attacker-controlled bytes straight past the end of the non-paged pool chunk. Real-world exploitation (and why careless EternalBlue runs frequently trigger `BAD_POOL_HEADER` or `PAGE_FAULT_IN_NONPAGED_AREA` blue screens) relies on careful pool grooming—interleaving `SrvNet` buffer allocations (`SRVNET_BUFFER_HDR`) alongside the overflowed `FEA` chunk so overwritten function pointers or MDL addresses land deterministically.

It is also worth distinguishing why disabling SMBv1 stops MS17-010 even before a patch cycle finishes. Windows separates legacy SMBv1 server handling (`srv.sys`) from the modern SMB 2.x/3.x stack (`srv2.sys`). All six CVEs bundled under MS17-010 (`CVE-2017-0143` through `CVE-2017-0148`, spanning EternalBlue, EternalRomance, and EternalChampion) live inside `srv.sys` transaction and write-request parsing. Turning off SMBv1 removes `srv.sys` from the network attack surface immediately without touching modern SMBv2/v3 file shares.

## Verifying Exposure and Disabling SMBv1 Cleanly

Checking whether a Windows host is patched (`KB4012212` on Windows 7 / Server 2008 R2, or subsequent cumulative rollups) is only half the audit; you also want SMBv1 disabled at the protocol layer and unloaded at the driver layer. On Windows Server and modern clients, audit and disable SMBv1 via PowerShell:

```powershell
# 1. Audit SMB dialect config, signing, and legacy SMBv1 driver state
Get-SmbServerConfiguration | Select-Object EnableSMB1Protocol, EnableSMB2Protocol, RequireSecuritySignature, AuditSmb1Access
Get-HotFix -Id KB4012212 -ErrorAction SilentlyContinue
sc.exe qc mrxsmb10

# 2. Disable SMBv1 immediately and remove the optional OS feature
Set-SmbServerConfiguration -EnableSMB1Protocol $false -Force
Disable-WindowsOptionalFeature -Online -FeatureName SMB1Protocol -NoRestart
```

Watch out for a subtle production edge case before flipping `EnableSMB1Protocol` to `$false` across an active fleet: legacy multi-function printers, scanner dropboxes, and aging NAS appliances sometimes silently negotiate `NT LM 0.12`. Before disabling SMBv1, enable Microsoft's built-in audit flag (`Set-SmbServerConfiguration -AuditSmb1Access $true`) and monitor Event ID `3000` in `Applications and Services Logs\Microsoft\Windows\SMBServer\Audit` for a week to identify which client IPs still speak SMBv1. Also keep the operational difference between configuration and feature removal in mind: `Set-SmbServerConfiguration -EnableSMB1Protocol $false` takes effect immediately for new inbound SMBv1 handshakes, whereas `Disable-WindowsOptionalFeature -FeatureName SMB1Protocol` removes the `srv.sys` and `mrxsmb10.sys` drivers completely after the next reboot—eliminating any chance that a registry drift or fallback script silently re-enables the legacy dialect. Alongside disabling SMBv1, enforce `RequireSecuritySignature = $true` on servers via Group Policy so SMBv2/v3 sessions cannot be relayed either.

On Linux file servers running Samba, enforce SMB 2.1+ minimum dialects and restrict `139/445` at the host firewall so lateral workstation scans never reach the daemon:

```bash
# /etc/samba/smb.conf (global section) -> reject SMBv1 / NT1 negotiation
#   server min protocol = SMB2_10
#   client min protocol = SMB2_10
testparm -s | grep -i "min protocol"

# Confirm locally that NT1 negotiation is rejected
smbclient -L //127.0.0.1 -N -m NT1

# Block external or cross-workstation SMB exposure at the host firewall (nftables)
nft add rule inet filter input tcp dport { 139, 445 } ip saddr != 10.20.0.0/24 drop
```

## Detection Engineering & Wire Telemetry

Even after patching and disabling SMBv1, SOC teams should treat any `NT LM 0.12` handshake or SMBv1 transaction opcode on the wire as high-signal telemetry. Modern Windows and Samba endpoints use SMB2/SMB3 headers (`0xFE 'S' 'M' 'B'`), never legacy SMBv1 (`0xFF 'S' 'M' 'B'`) transaction commands like `SMB_COM_TRANSACTION2` (`0x32`), `SMB_COM_TRANSACTION2_SECONDARY` (`0x33`), or `SMB_COM_NT_TRANSACT` (`0xa0`).

```bash
# Filter PCAP traffic for suspicious SMBv1 transaction opcodes and PeekNamedPipe probes
tshark -r lab_capture.pcap -Y "smb.cmd == 0x32 || smb.cmd == 0x33 || smb.cmd == 0xa0" \
  -T fields -e frame.time_relative -e ip.src -e ip.dst -e smb.cmd -e smb.nt_status

# Watch for MS17-010 scanner fingerprints (STATUS_INSUFF_SERVER_RESOURCES = 0xc0000205)
tshark -r lab_capture.pcap -Y "smb.nt_status == 0xc0000205" \
  -T fields -e frame.time_relative -e ip.src -e ip.dst -e smb.cmd
```

In Zeek (`smb_files.log` / `notice.log`) or Suricata, pairing alerts on `smb.cmd` `0x32`/`0xa0` with workstation-to-workstation `445/TCP` connection spikes catches both active EternalBlue exploitation attempts and internal vulnerability scanners within seconds. On Windows hosts where full PCAP inspection is unavailable, auditing Security Event ID `5145` (*A network share object was checked to see whether client can be granted desired access*) targeting `\IPC$` from non-administrative workstation IPs provides an equally crisp host-side trail when scanners or worms enumerate pipes before launching a payload.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)
