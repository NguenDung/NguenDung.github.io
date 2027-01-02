---
title: "TryHackMe — Ice: Isolating Legacy Media Services & Service Account Hardening"
description: "Running media daemons under unprivileged accounts and removing outdated binaries — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-01-24"
slug: "thm-ice-media-server-isolation-and-least-priv"
category: "Linux"
series: "tryhackme"
seriesOrder: 18
difficulty: "Beginner"
tags: ["tryhackme", "networking", "priv-esc", "blue-team"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 5
---

Most beginners expect SMB (`445`) or RDP (`3389`) to be the main story when scanning TryHackMe's **Ice** box. Instead, the whole host folds through TCP `8000`—an unassuming **Icecast 2.0.1** media streaming daemon left running with broad Windows privileges. That combination is surprisingly faithful to real-world infrastructure: radio automation servers, internal digital signage players, and lobby kiosk boxes rarely get patched because nobody wants to interrupt an active stream, leaving a memory-unsafe C parser exposed straight on the network.

![Suisei Linux](/assets/images/picoctf/suisei-8.gif)

---

## Why Forgotten Media Daemons Become Crown-Jewel Pivots

Ice exposes two compounding failures rather than a single bug:

1. **An unauthenticated memory-corruption parser on port `8000`:** Icecast `2.0.1` parses raw HTTP headers in C with fixed-size internal bounds.
2. **Excessive runtime authority:** The streaming daemon runs in an elevated Windows user/token context instead of a stripped-down service identity.

```text
[Network Client]
       |  HTTP request with >32 headers on TCP 8000
       v
[Icecast 2.0.1 (httpp_parse)]
       |  Out-of-bounds header pointer write (CVE-2004-1561)
       v
[Compromised Service Process]
       |  Over-privileged account / admin / token rights
       v
[Full Host Control (NT AUTHORITY\SYSTEM)]
```

If either layer had been fixed—patching Icecast *or* confining the process inside an unprivileged sandbox—an external attacker could not turn a single HTTP request into full OS ownership.

---

## Fingerprinting the Streaming Surface

During an authorized lab check, scanning both standard Windows management ports and common streaming ports immediately separates the OS control plane from the exposed Icecast server:

```bash
$ nmap -sV -sC -Pn -p 135,139,445,3389,8000 10.10.42.19
PORT     STATE SERVICE       VERSION
135/tcp  open  msrpc         Microsoft Windows RPC
139/tcp  open  netbios-ssn   Microsoft Windows netbios-ssn
445/tcp  open  microsoft-ds  Windows 7 Professional 7601 Service Pack 1
3389/tcp open  ms-wbt-server Microsoft Terminal Services
8000/tcp open  http          Icecast streaming media server
|_http-title: Site doesn't have a title (text/html).
```

A lightweight header probe with `curl` confirms the exact version banner (`Server: Icecast 2.0.1`) without sending any exploit traffic. Notice an important defensive lesson here too: even if your firewall blocks SMB (`445`) and RDP (`3389`) from guest or user VLANs, leaving port `8000` reachable for audio playback still exposes the host if the daemon listening there is unpatched.

---

## Under the Hood of CVE-2004-1561 and Token Blast Radius

Why does **CVE-2004-1561** trigger without sending a huge single payload? Inside Icecast `<= 2.0.1`, the HTTP header parser (`httpp_parse()` in `src/httpp/httpp.c`) splits incoming `Key: Value` header lines and stores pointers in a fixed-length array capped at `32` entries while looping over the request buffer. Sending `33` or more short HTTP headers causes the loop index to step past the end of that array without a bounds check, overwriting adjacent memory (including saved frame/control pointers) and letting an attacker redirect control flow inside the Icecast process.

On older Windows builds such as Windows 7 SP1, third-party executables compiled back in 2004 typically lack `/DYNAMICBASE` (ASLR) and `/NXCOMPAT` (DEP) flags on their own `.exe` and bundled DLLs. Even when the host OS supports exploit mitigations globally, un-rebased legacy modules leave fixed executable addresses in memory for payload staging.

From a defensive engineering perspective, what happens *after* code execution is where the architecture truly failed. A streaming daemon only needs to bind TCP `8000`, read media playlists/streams, and write its own log file. When that service runs under an account with local administrative rights—or even a non-admin service context holding `SeImpersonatePrivilege` or `SeAssignPrimaryTokenPrivilege`—an ordinary application bug immediately escalates to `NT AUTHORITY\SYSTEM`. Under Windows token security, `SeImpersonatePrivilege` lets any compromised process impersonate a higher-privileged client token connected over named pipes or COM/RPC, bridging a service-level foothold straight to `SYSTEM`. Conversely, stripping impersonation privileges and running under a `Restricted` Virtual Account stops that bridge even if a parser bug triggers.

---

## Auditing Windows Service Accounts & Linux systemd Units

Before you can harden a media host, you need visibility into what is actually listening and which privileges each service carries. On Windows servers, inspect non-Microsoft services, their binary paths, and active token rights directly from PowerShell:

```powershell
# List running third-party services, identities, and executable paths
Get-CimInstance Win32_Service |
  Where-Object { $_.PathName -notmatch 'System32' -and $_.State -eq 'Running' } |
  Select-Object Name, StartName, ProcessId, PathName |
  Format-Table -AutoSize

# Inspect privileges granted to a service SID or current token
sc.exe qprivs Icecast
whoami /priv
```

Watch out for a common audit blind spot: an account that is *not* in `BUILTIN\Administrators` on paper can still reach `SYSTEM` if it belongs to `Backup Operators`, retains `SeImpersonatePrivilege`, or has write permissions to its own installation directory.

On Linux streaming servers, `systemd-analyze security` flags overly permissive service units in one command:

```bash
$ systemd-analyze security icecast2.service | grep -E "DynamicUser|ProtectSystem|CapabilityBoundingSet|Exposure"
  ✗ DynamicUser=                                Service runs as static user
  ✗ CapabilityBoundingSet=~CAP_SYS_ADMIN        Service has full capability set
  ✗ ProtectSystem=                              Service has full write access to /etc /usr
→ Overall exposure level for icecast2.service: 9.2 UNSAFE 😨
```

---

## Containment: Least-Privilege Accounts, Sandboxing & Detection

Remediating legacy media infrastructure takes two steps: **upgrade or retire** unsupported Icecast `2.0.x` builds (moving to maintained `2.4.x+` releases), and **contain** the process so any future parser flaw stays trapped.

On Linux, drop a `systemd` override (`systemctl edit icecast2.service`) stripping root capabilities, locking the filesystem read-only, and filtering syscalls:

```ini
[Service]
User=icecast
Group=icecast
DynamicUser=yes
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
ReadOnlyPaths=/etc/icecast2
LogsDirectory=icecast2
CapabilityBoundingSet=
RestrictAddressFamilies=AF_INET AF_INET6
SystemCallFilter=@system-service
SystemCallErrorNumber=EPERM
MemoryDenyWriteExecute=yes
```

On Windows hosts, configure the service under a dedicated **Virtual Account** (`NT SERVICE\Icecast`) or **Group Managed Service Account (gMSA)** with `ServiceSidType` set to `Restricted` (`sc.exe sidtype Icecast restricted`), apply `SeDenyInteractiveLogonRight`, and verify `sc.exe qprivs` shows zero impersonation privileges. Also lock down NTFS permissions on the installation directory (`icacls "C:\Program Files (x86)\Icecast"`) so neither `BUILTIN\Users` nor the service account itself can overwrite binaries or load arbitrary plugins. Finally, place port `8000` behind an authenticated reverse proxy or isolated media VLAN, and monitor endpoint telemetry (Sysmon Event ID `1` or Linux `auditd`) for a streaming binary like `icecast.exe` or `icecast2` ever spawning `cmd.exe`, `powershell.exe`, or `/bin/sh`—a media server has no legitimate reason to fork an interactive shell or initiate outbound SMB/LDAP connections.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)
