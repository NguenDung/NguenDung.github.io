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
readingTime: 6
---

Watch a packet capture of an **SMBv1** `Negotiate Protocol` handshake and two fields immediately stand out: the dialect list terminates at `NT LM 0.12`, and the server response reports `Security Signatures: not required`. Before a single named pipe is opened, that handshake tells defenders why **HTB Retired — Legacy** (Windows XP SP3) turns flat internal segments into single-hop lateral movement zones—and how to contain End-of-Life (EOL) Windows systems when immediate OS replacement is blocked by legacy hardware.

![Suisei Recon](/assets/images/picoctf/suisei-2.gif)

---

## Protocol Surface on an Exposed Windows XP Host

Legacy exposes `139/tcp` (NetBIOS Session Service) and `445/tcp` (direct SMB-over-TCP, using a 4-byte NetBIOS session framing header without the older calling/called name handshake). Modern Windows releases negotiate SMBv2/SMBv3 (`2.02` through `3.1.1`) with AES-128-GCM/CCM encryption and SHA-512 pre-authentication integrity hashes. Windows XP SP3, which exited extended support in April 2014, speaks only **SMBv1** and leaves message signing optional by default:

```text
Client                     Legacy (XP SP3, 445/tcp)
  |--- SMB_COM_NEGOTIATE (NT LM 0.12) ------->|
  |<-- SecurityMode: Signing NOT required ----|  No cryptographic MAC on frames
  |--- SMB_COM_SESSION_SETUP_ANDX (Anon) ---->|  Null / Guest IPC$ session allowed
  |--- SMB_COM_TREE_CONNECT_ANDX (\\..\IPC$) ->|
  |--- TRANS2 / DCERPC (\srvsvc, \browser) -->|  Reaches srv.sys / netapi32.dll
```

Because `RestrictAnonymous` defaults to `0` on unhardened XP images, `IPC$` session setup permits null or guest negotiation, letting unauthenticated clients reach both kernel-mode (`srv.sys`) and user-mode RPC (`netapi32.dll`) parsers without valid domain credentials.

---

## Non-Destructive SMB Fingerprinting & Wire Checks

During an authorized internal audit, passive traffic inspection paired with non-destructive `nmap` NSE scripts confirms dialect support and signing policy without risking a kernel BSOD on fragile legacy hosts:

```bash
$ nmap -sV -p 139,445 --script smb-os-discovery,smb-security-mode,smb-protocols 10.10.10.4
PORT    STATE SERVICE      VERSION
139/tcp open  netbios-ssn  Microsoft Windows netbios-ssn
445/tcp open  microsoft-ds Windows XP microsoft-ds
Host script results:
| smb-os-discovery:
|   OS: Windows XP (Windows 2000 LAN Manager)
|   Computer name: legacy
| smb-protocols:
|   dialects:
|     NT LM 0.12 (SMBv1) [dangerous, but default]
| smb-security-mode:
|   authentication_level: user
|   challenge_response: supported
|_  message_signing: disabled (dangerous, but default)
```

On the host itself, verify active listeners and bound interfaces directly with `Get-NetTCPConnection -LocalPort 139,445 -State Listen` so hidden dual-homed NICs or forgotten lab interfaces do not bypass perimeter rules. On the network capture side, `tshark` cleanly separates legacy SMBv1 negotiations (`smb.cmd == 0x72`) from SMB2/3 (`smb2`) traffic and exposes whether `SMB Flags2` sets the security-signature bit (`0x0004`):

```bash
# Flag SMBv1 Negotiate Protocol packets and check signing flags in a pcap
tshark -r internal_segment.pcap -Y "smb.cmd == 0x72 || smb2.cmd == 0" \
  -T fields -e ip.src -e ip.dst -e smb.dialect -e smb.flags2.sec_sig
```

Unlike generic banner scans (`-sV`), `smb-protocols` sends an explicit `Negotiate Protocol` dialect list and records the exact dialect chosen by the server—making it reliable even when OS fingerprinting strings are masked or stale. Note the two compounding risks when `message_signing: disabled` appears alongside `NT LM 0.12`:
1. **Unauthenticated RCE exposure:** Legacy SMBv1 parsers remain reachable without valid credentials.
2. **NTLM relay vulnerability:** Even on patched hosts, unsigned SMB allows an on-path attacker to intercept an NTLMv2 challenge-response exchange from a client and relay it verbatim to another SMB server—something SMB signing blocks by tying an HMAC-SHA256 or AES-CMAC signature to each message using the session key. Notice also how clients connecting by raw IP (`\\10.10.10.4\IPC$`) rather than Active Directory DNS hostname automatically fall back from Kerberos to NTLM authentication, widening the relay window whenever internal tooling hardcodes IP literals.

---

## Inside MS08-067 & MS17-010

Legacy is historically notable because two distinct classes of memory corruption sit behind that same `445/tcp` listener:

- **MS08-067 (`CVE-2008-4250`, `netapi32.dll`):** Triggered over a DCE/RPC call to `NetpwPathCanonicalize()` via the `\srvsvc` or `\browser` named pipes. When canonicalizing sequences containing consecutive `..\` path traversals, flawed backward pointer arithmetic fails to check bounds against the start of the destination buffer inside the Server service (`svchost.exe`), overflowing a stack buffer under `NT AUTHORITY\SYSTEM`.
- **MS17-010 (`CVE-2017-0144`, `srv.sys`):** Triggered directly inside the SMBv1 kernel driver (`SrvOs2FeaListToNt()`) when parsing OS/2 Extended Attribute (`FEA`) lists inside `SMB_COM_TRANSACTION2` (`TRANS2_OPEN2`) requests. A type-casting mismatch between a 16-bit `WORD` and 32-bit `DWORD` size calculation in `SizeOfListInBytes` under-allocates the destination buffer and writes out of bounds into adjacent **kernel non-paged pool** memory.

Two platform-level factors amplify both bugs on Windows XP. First, XP lacks ASLR (introduced in Windows Vista) and enables hardware DEP conservatively, making stack and pool addresses highly predictable. Second, kernel pool corruption in `srv.sys` leaves zero margin for heap-layout mistakes—reckless active exploit scanners run against live OT or medical XP hosts frequently trigger immediate bugcheck crashes (`0x00000019` or `0x00000050`), which is why passive traffic analysis and dialect checks are far safer during live production audits.

---

## Hardening SMB Signing, Disabling SMBv1 & Network Containment

On every supported Windows server and workstation, disable the SMBv1 driver completely and enforce signing via PowerShell or Group Policy (`Microsoft network server: Digitally sign communications (always)`):

```powershell
# Audit current SMB configuration and legacy registry keys before modifying production policies
Get-SmbServerConfiguration | Select-Object EnableSMB1Protocol, EnableSMB2Protocol, RequireSecuritySignature, EncryptData
reg query HKLM\SYSTEM\CurrentControlSet\Services\LanmanServer\Parameters /v RequireSecuritySignature

# Disable SMBv1 and mandate SMB signing on supported Windows hosts
Set-SmbServerConfiguration -EnableSMB1Protocol $false -RequireSecuritySignature $true -Force
Set-SmbClientConfiguration -RequireSecuritySignature $true -Force
```

When Linux Samba shares coexist on the same domain, mirror those constraints in `/etc/samba/smb.conf`:

```ini
[global]
   server min protocol = SMB2_10
   server signing = mandatory
   smb encrypt = desired
   ntlm auth = ntlmv2-only
```

Watch out for two common real-world edge cases when tightening SMB across an estate. First, older multifunction printers, badge scanners, or CNC controllers occasionally require SMBv1 to drop scans into a file share. **Never re-enable SMBv1 or drop signing across your core file servers to accommodate one device.** Isolate legacy endpoints into a dedicated quarantine VLAN and broker transfers through a hardened, single-purpose ingress host. Second, remember that SMB signing authenticates integrity (preventing relay and tampering) rather than confidentiality—for sensitive file shares traversing untrusted network segments, enable SMBv3 encryption (`EncryptData $true`) alongside mandatory signing. On Windows 10/11 and Server 2016+, go a step further during image hardening by uninstalling the SMBv1 feature completely (`Disable-WindowsOptionalFeature -Online -FeatureName SMB1Protocol`) so the legacy driver (`mrxsmb10.sys`) cannot even be loaded dynamically, and block SMB lateral paths across subnets with `nftables` at the gateway:

```bash
# Isolate an EOL host subnet (10.10.50.0/24) at the Linux perimeter gateway
# Block all outbound SMB and allow inbound 445/tcp solely from one vetted jump/backup host
nft add rule inet filter forward ip saddr 10.10.50.0/24 tcp dport { 139, 445 } drop
nft add rule inet filter forward ip daddr 10.10.50.0/24 ip saddr != 10.10.99.10 tcp dport { 139, 445 } drop
```

---

## Network Telemetry & Detection Controls

- **Alert on any `NT LM 0.12` negotiation:** On a modern enterprise network, Zeek `smb_mapping` or Suricata alerts matching SMBv1 protocol negotiation are high-signal anomalies indicating either a forgotten EOL host or an active downgrade/scanning tool.
- **Monitor anonymous `IPC$` and named-pipe sweeps:** Alert when workstations initiate high-rate `IPC$` tree connects, DCE/RPC calls to `\srvsvc` (`NetpwPathCanonicalize`) or `\browser`, or malformed `SMB_COM_TRANSACTION2` requests carrying oversized `FEA` counts across peer workstation subnets—workstations rarely have any legitimate reason to speak `445/tcp` to other workstations.
- **Verify signing enforcement continuously:** Schedule periodic `nmap --script smb-security-mode` or PowerShell compliance checks to catch GPO drift before an NTLM relay path reopens, and pair them with Windows Event Logs tracking SMBv1 client connections (`Microsoft-Windows-SMBServer/Audit`) before removing legacy protocol drivers permanently.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/linux/suimaid.gif)
