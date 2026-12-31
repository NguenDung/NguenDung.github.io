---
title: "TryHackMe — Relevant: Isolating File Shares from IIS Web Roots"
description: "Separating SMB storage volumes from executable IIS application directories — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-09-26"
slug: "thm-relevant-smb-share-hygiene-and-iis-isolation"
category: "Web"
series: "tryhackme"
seriesOrder: 22
difficulty: "Intermediate"
tags: ["tryhackme", "web", "networking", "priv-esc"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ **TryHackMe — Relevant** is one of the best Windows boxes for illustrating a subtle architectural failure: two perfectly normal services—an SMB file share and an IIS web server—become a remote code execution vector simply because they point at the **exact same directory on disk**.

![Suisei Intro](/assets/images/suisei/chibi.gif)

---

## Architecture Flaw: Shared Storage Meets IIS

On Relevant, SMB (`445/tcp`) exposes a custom share named `nt4wrksv` with anonymous read/write permissions, holding a Base64-encoded `passwords.txt` note. Meanwhile, an alternate IIS site listens on `49663/tcp` and serves `/nt4wrksv/` directly from that same folder.

That overlap collapses two distinct trust boundaries into one:

- **SMB expects passive file storage** (documents, configuration backups), so administrators sometimes leave broad write ACLs on internal drop shares.
- **IIS treats `.aspx` files inside an application directory as executable C# / .NET code**, compiled on the fly by `w3wp.exe`.

When an anonymous SMB share maps onto an executable IIS virtual directory, uploading an `.aspx` file over port `445` immediately turns into server-side code execution over port `49663`.

---

## Inspecting Exposed SMB Shares & IIS Virtual Directories

From a lab audit perspective, you verify this overlap in two steps: first enumerate accessible SMB shares and test whether they allow guest/anonymous listing, then check IIS site bindings and physical paths on the Windows host:

```bash
$ smbclient -N -L //10.10.x.x
	Sharename       Type      Comment
	---------       ----      -------
	ADMIN$          Disk      Remote Admin
	C$              Disk      Default share
	IPC$            IPC       Remote IPC
	nt4wrksv        Disk      

$ curl -sS -I http://10.10.x.x:49663/nt4wrksv/passwords.txt | head -n 4
HTTP/1.1 200 OK
Content-Type: text/plain
Server: Microsoft-IIS/10.0
```

On the Windows host itself, PowerShell's `SmbShare` and `WebAdministration` modules immediately expose both the overly permissive share ACL and the overlapping IIS `physicalPath`:

```powershell
# Audit SMB share permissions and IIS virtual directory mappings
Get-SmbShare -Name "nt4wrksv" | Select-Object Name, Path
Get-SmbShareAccess -Name "nt4wrksv" | Format-Table AccountName, AccessControlType, AccessRight

Import-Module WebAdministration
Get-WebVirtualDirectory | Select-Object Site, Path, physicalPath
icacls "C:\inetpub\wwwroot\nt4wrksv"
```

If `Get-SmbShare` and `Get-WebVirtualDirectory` return the same underlying NTFS path—and `Everyone` or `Anonymous Logon` has `Change` or `Full` access—you have an SMB-to-RCE bridge.

---

## Why SeImpersonatePrivilege Amplifies Web Compromises

Relevant also shows why service-account privileges turn IIS compromises into `NT AUTHORITY\SYSTEM`. Running `whoami /priv` inside an IIS `w3wp.exe` worker process frequently reveals `SeImpersonatePrivilege` enabled by default for `IIS APPPOOL\*` identities. When an attacker obtains code execution inside the AppPool process, token-impersonation techniques (such as PrintSpoofer or RoguePotato on unpatched/default configurations) abuse `SeImpersonatePrivilege` to elevate to `SYSTEM`.

The primary defense is preventing arbitrary code from ever running inside `w3wp.exe`, reinforced by keeping Windows Server patched, isolating each site in its own dedicated AppPool identity, and auditing custom service accounts so `SeImpersonatePrivilege` is never handed to untrusted workloads. Remember that default IIS AppPool tokens rely on `IIS APPPOOL\<PoolName>`, which expects strict file-system isolation around `wwwroot` rather than shared writeable drop boxes.

---

## Isolating SMB Shares & Hardening IIS AppPools

Fix the architecture at three layers: separate storage from web roots, revoke anonymous SMB access, and disable script handlers on static directories:

```powershell
# 1. Remove Everyone / Anonymous access from the SMB share
Revoke-SmbShareAccess -Name "nt4wrksv" -AccountName "Everyone" -Force
Grant-SmbShareAccess -Name "nt4wrksv" -AccountName "DOMAIN\FileShareUsers" -AccessRight Read -Force

# 2. Relocate SMB files out of C:\inetpub\wwwroot completely
Move-Item "C:\inetpub\wwwroot\nt4wrksv" "D:\Shares\nt4wrksv"
Set-SmbPathAcl -Name "nt4wrksv"
```

If an IIS directory must ever serve static downloads, drop a restrictive `web.config` inside it to strip script execution handlers (`*.aspx`, `*.ashx`, `*.asmx`) and force static-only delivery:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<configuration>
  <system.webServer>
    <handlers accessPolicy="Read">
      <clear />
      <add name="StaticFile" path="*" verb="GET,HEAD"
           modules="StaticFileModule,DefaultDocumentModule,DirectoryListingModule"
           resourceType="Either" requireAccess="Read" />
    </handlers>
  </system.webServer>
</configuration>
```

---

## Windows Audit Takeaways

- **Never overlap shares and web roots:** Keep SMB share paths on a separate volume (`D:\Shares\`) completely outside `C:\inetpub\wwwroot\`.
- **Disable anonymous SMB enumeration:** Set `RestrictAnonymous` policies and remove `Everyone` / `Guest` from custom share ACLs and NTFS permissions.
- **Keep credentials out of flat files:** Never store plaintext or Base64-encoded service passwords (`passwords.txt`) on shared storage; use Windows Credential Manager or a dedicated secrets vault.
- **Restrict IIS script execution:** Apply `accessPolicy="Read"` in `web.config` on any upload or asset directory so `.aspx` files cannot compile or run.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
