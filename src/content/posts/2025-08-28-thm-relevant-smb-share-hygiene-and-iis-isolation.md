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
readingTime: 5
---

Two standard Windows Server roles—an SMB file share and an IIS application pool—can look completely benign in isolation and still produce instant remote code execution when they point at the **exact same NTFS directory**. That trust-boundary collision is the core lesson behind **TryHackMe — Relevant**, and it shows up surprisingly often on internal Windows servers where administrators drop a shared folder inside `C:\inetpub\wwwroot` for convenience.

![Suisei Intro](/assets/images/markdown/suii.gif)

---

## When Passive Storage Meets an Active IIS Handler

On Relevant, SMB (`445/tcp`) exposes a custom share named `nt4wrksv` with anonymous read/write access, containing a Base64-encoded `passwords.txt` note. Meanwhile, an alternate IIS site listens on `49663/tcp` and serves `/nt4wrksv/` straight from that same directory on disk:

```text
  [SMB Client] ──(445/tcp, anonymous write)──┐
                                              ▼
                                 C:\inetpub\wwwroot\nt4wrksv\
                                              ▲
  [HTTP Client] ─(49663/tcp)──▶ IIS w3wp.exe ─┴─▶ PageHandlerFactory compiles .aspx
                                                   └─▶ runs under IIS APPPOOL\* token
```

Because SMB treats files purely as passive storage, leaving write permissions on a drop folder feels low-risk if no executables run over SMB. IIS operates under the opposite assumption: anything inside an IIS application directory with a mapped script extension (`.aspx`, `.ashx`, `.asmx`) is handed to `System.Web.UI.PageHandlerFactory`, dynamically compiled by the .NET CLR into a temporary assembly under `C:\Windows\Microsoft.NET\Framework64\...\Temporary ASP.NET Files\`, and executed inside `w3wp.exe`. Mapping a writable SMB share onto an IIS physical path bridges port `445` write access directly into port `49663` server-side execution—even when that IIS site sits on a forgotten high port left behind from an internal admin tool or staging test.

Two real-world quirks make this misconfiguration surprisingly persistent:
- **Guest and null-session SMB fallbacks:** Older Windows Server configurations or custom shares granted to `Everyone` allow unauthenticated enumeration and writes even when domain credentials are absent.
- **Shadow IIS bindings:** Security teams routinely lock down ports `80` and `443` while overlooking alternate IIS bindings on ports like `49663` or `8080` that inherit the same root folder or virtual directory mappings.

---

## Auditing SMB Shares and IIS Physical Paths

To verify whether this overlap exists from the network or locally on a Windows host, correlate the SMB share listing with HTTP responses, then inspect the local `SmbShare` and `WebAdministration` configuration:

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

On the Windows host itself, PowerShell surfaces both the overly broad share ACL and the overlapping IIS `physicalPath`:

```powershell
# Audit SMB share permissions and IIS virtual directory mappings
Get-SmbShare -Name "nt4wrksv" | Select-Object Name, Path
Get-SmbShareAccess -Name "nt4wrksv" | Format-Table AccountName, AccessControlType, AccessRight

Import-Module WebAdministration
Get-WebVirtualDirectory | Select-Object Site, Path, physicalPath
icacls "C:\inetpub\wwwroot\nt4wrksv"
```

Pay attention to how Windows evaluates access: effective remote permissions equal the **most restrictive intersection** of the SMB **Share ACL** (`Get-SmbShareAccess`) and the underlying **NTFS ACL** (`icacls`). A common failure mode happens when an administrator sets the Share ACL to `Everyone: Full` assuming NTFS restricts writes, while `C:\inetpub\wwwroot\nt4wrksv` inherited permissive local `Users` or `Authenticated Users` write rights—or vice versa, leaving a write path open the moment someone lands a low-privilege account.

---

## Why `SeImpersonatePrivilege` Turns `w3wp.exe` Into `SYSTEM`

Once arbitrary C# executes inside `w3wp.exe`, Windows privilege mechanics take over. Running `whoami /priv` from an IIS worker context almost always displays `SeImpersonatePrivilege` enabled:

```text
PRIVILEGES INFORMATION
----------------------
Privilege Name                Description                               State
============================= ========================================= =======
SeAssignPrimaryTokenPrivilege Replace a process level token             Enabled
SeImpersonatePrivilege        Impersonate a client after authentication Enabled
```

IIS assigns each application pool a virtual service identity (`IIS APPPOOL\<PoolName>`) or runs under `NETWORK SERVICE`, both of which hold `SeImpersonatePrivilege` by design so IIS can impersonate authenticated Windows/Kerberos users. The downside is architectural: any attacker holding `SeImpersonatePrivilege` inside `w3wp.exe` can coerce or capture a high-privilege named-pipe or COM/RPC connection (such as PrintSpoofer or RoguePotato patterns depending on Windows Server build and patch level) and duplicate an `NT AUTHORITY\SYSTEM` primary token via `ImpersonateNamedPipeClient()` and `CreateProcessAsUser()`.

You usually cannot strip `SeImpersonatePrivilege` from an IIS pool that relies on Windows Integrated Authentication without breaking user delegation, and removing it locally still leaves `w3wp.exe` able to read application connection strings or lateral-move with the machine account. That is why **preventing untrusted file writes and code compilation inside `wwwroot` is the primary control**, reinforced by isolating each web app into its own AppPool identity, disabling unused Windows features like Print Spooler on web servers, and keeping Server builds patched against RPC/named-pipe coercion vectors.

---

## Separating Storage, Locking Handlers, and Watching Edge Cases

Remediating this architecture takes three coordinated changes: relocate SMB storage off the web root, revoke anonymous/wildcard share grants, and strip script handlers from any directory meant only for static files:

```powershell
# 1. Remove Everyone / Anonymous access from the SMB share
Revoke-SmbShareAccess -Name "nt4wrksv" -AccountName "Everyone" -Force
Grant-SmbShareAccess -Name "nt4wrksv" -AccountName "DOMAIN\FileShareUsers" -AccessRight Read -Force

# 2. Relocate SMB files completely off the IIS web root volume
Move-Item "C:\inetpub\wwwroot\nt4wrksv" "D:\Shares\nt4wrksv"
Set-SmbPathAcl -Name "nt4wrksv"
```

If an IIS directory legitimately serves static assets or downloads, drop a restrictive `web.config` inside it so `StaticFileModule` handles requests without invoking ASP.NET compilation:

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

Watch out for a subtle edge case here: **never rely on `web.config` alone if users can write to that folder over SMB or an upload endpoint**. Unless `<handlers>` is locked at the server level inside `applicationHost.config` (`overrideModeDefault="Deny"`), an attacker who can overwrite `web.config` can simply restore `.aspx` execution or map an arbitrary extension like `.txt` to the ASP.NET handler. Even better, disable **WebDAV Publishing** if it isn't required, verify `Request Filtering` blocks unexpected extensions, and move shared folders onto an isolated volume (`D:\Shares\`) so IIS never sees them at all.

Another operational gotcha is **virtual directory inheritance**: if a parent IIS site enables directory browsing or script execution, child virtual directories inherit those settings unless explicitly cleared. Running `Get-WebVirtualDirectory` and `Get-WebConfigurationProperty -Filter "system.webServer/handlers"` across every site binding ensures no forgotten staging site still maps onto a shared NTFS folder.

---

## Detection & Hardening Checklist

- **Enforce strict storage separation:** Keep SMB shares on a dedicated volume (`D:\Shares\`) outside `C:\inetpub\wwwroot\`, and audit `Get-SmbShare` vs `Get-WebVirtualDirectory` paths periodically.
- **Eliminate anonymous shares & flat-file secrets:** Remove `Everyone`, `Guest`, and `Anonymous Logon` from custom shares, and never leave Base64-encoded or plaintext credentials (`passwords.txt`) in shared folders.
- **Lock handler overrides in `applicationHost.config`:** Set `overrideModeDefault="Deny"` for `<handlers>` on static/upload directories alongside `accessPolicy="Read"`.
- **Alert on anomalous IIS behavior:** In Sysmon/EDR, monitor **Event ID 11** (`FileCreate`) for `.aspx`, `.ashx`, or `web.config` writes under `inetpub`, and **Event ID 1** (`ProcessCreate`) whenever `w3wp.exe` spawns `cmd.exe`, `powershell.exe`, or `whoami.exe`.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
