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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ TryHackMe's **Ice** room looks deceptively simple on the surface: one exposed streaming port, an ancient media daemon, and an almost instant privilege escalation path. Beneath the CTF flag, though, it is a textbook case study in why legacy media services must never run with broad host privileges or unpatched network parsers.

![Suisei Linux](/assets/images/picoctf/suisei-8.gif)

---

## Lab Scope & Legacy Service Exposure

Ice centers on an unpatched **Icecast 2.0.1** streaming server listening on TCP port `8000`. In real infrastructure—radio automation boxes, internal kiosk servers, or conference room media appliances—audio/video daemons often survive for years untouched because "nobody wants to break the stream." That operational inertia leaves two compounding weaknesses in place: a memory-unsafe C parser facing the network, and a service identity holding far more authority than binding a socket and reading static media files requires.

---

## Service Enumeration & Version Fingerprinting

During an authorized lab assessment, standard TCP discovery immediately separates the Windows RPC/SMB management plane from the exposed streaming daemon on port `8000`:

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

Banner and response headers identify the server as **Icecast 2.0.1**, which is vulnerable to **CVE-2004-1561**. Notice how little attack surface needs to be visible: even if SMB (`445`) and RDP (`3389`) are firewalled from untrusted VLANs, exposing port `8000` alone provides a direct unauthenticated entry point into the host.

---

## Why CVE-2004-1561 Escalated Beyond Port 8000

In Icecast `<= 2.0.1`, the HTTP request parser (`httpp_parse` in `src/httpp/httpp.c`) allocates a fixed array of `32` header pointers on the stack or heap structure when processing client HTTP requests. Sending more than `32` headers—without even sending a massive single buffer—causes an off-by-N out-of-bounds write as additional header pointers overwrite adjacent control data, culminating in arbitrary code execution inside the Icecast process.

From an engineering standpoint, the second failure is just as critical as the C bug: **blast radius**. In the Ice lab, the compromised process runs under a local account that holds administrative rights (or token privileges like `SeImpersonatePrivilege`), turning an ordinary media-daemon crash into full `NT AUTHORITY\SYSTEM` access via standard print-spooler / token-impersonation techniques. If Icecast had been confined to a dedicated unprivileged account with zero administrative group membership and restricted filesystem ACLs, the exploit would have remained trapped inside an unprivileged sandbox.

---

## Auditing Service Privileges & Binary Inventory

In both Windows media appliances and Linux streaming hosts, defenders should periodically inventory every listening binary, its version, and the exact privileges attached to its runtime identity. On Windows hosts, query service accounts and token privileges directly:

```powershell
# Inspect non-Microsoft services, executable paths, and privilege tokens
Get-CimInstance Win32_Service |
  Where-Object { $_.PathName -notmatch 'System32' -and $_.State -eq 'Running' } |
  Select-Object Name, StartName, ProcessId, PathName |
  Format-Table -AutoSize

# Check token privileges of the current or target service context
whoami /priv
```

When migrating or operating Icecast on Linux hosts, `systemd-analyze security` exposes over-privileged service definitions in seconds:

```bash
$ systemd-analyze security icecast2.service | grep -E "DynamicUser|ProtectSystem|CapabilityBoundingSet|Exposure"
  ✗ DynamicUser=                                Service runs as static user
  ✗ CapabilityBoundingSet=~CAP_SYS_ADMIN        Service has full capability set
  ✗ ProtectSystem=                              Service has full write access to /etc /usr
→ Overall exposure level for icecast2.service: 9.2 UNSAFE 😨
```

---

## Hardening Architecture: Dedicated Service Accounts & Sandboxing

Fixing a legacy media server requires both patching (upgrading Icecast well past `2.4.x` or retiring unsupported builds) and structural containment so future parser bugs cannot touch the host OS. On Linux, drop a `systemd` override (`systemctl edit icecast2.service`) that enforces non-root execution, read-only system trees, and stripped capabilities:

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

On Windows servers, register media daemons under a dedicated **Group Managed Service Account (gMSA)** or **Virtual Account** (`NT SERVICE\Icecast`), deny interactive logon (`SeDenyInteractiveLogonRight`), strip `SeImpersonatePrivilege` / `SeAssignPrimaryTokenPrivilege`, and place port `8000` behind an authenticated reverse proxy or isolated DMZ VLAN. Never let a media streamer double as a general-purpose workstation or domain-joined management node.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)
