---
title: "TryHackMe — Windows PrivEsc: Service ACLs, Unquoted Paths & Token Rights"
description: "Auditing Windows service binary permissions, unquoted service paths with spaces, `AlwaysInstallElevated`, and `SeImpersonatePrivilege` exposure."
pubDate: "2025-12-19"
slug: "thm-windows-privesc-services-and-unquoted-paths"
category: "Linux"
series: "tryhackme"
seriesOrder: 12
difficulty: "Intermediate"
tags: ["tryhackme","active-directory","priv-esc","windows-logs","blue-team"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ TryHackMe's Windows privilege escalation rooms are a goldmine for understanding why small deployment oversights turn standard service accounts into full `NT AUTHORITY\SYSTEM` access. Today we'll walk through auditing service binary ACLs, unquoted paths, MSI policy flags, and Windows token privileges from an engineering and defender perspective.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Lab Scope & Windows Service Trust Model

Windows services are managed by the Service Control Manager (`services.exe`) and routinely run under high-privilege identities (`LocalSystem`, `LocalService`, or custom domain service accounts). When a low-privileged user can influence **what binary executes** or **what configuration SCM reads**, the service boundary collapses.

Four classic misconfigurations show up repeatedly during lab assessments and enterprise hardening reviews:

- **Unquoted `ImagePath` values** containing spaces outside `C:\Windows\`.
- **Permissive file or folder ACLs** on service binaries or parent directories.
- **Writable service registry/SCM permissions** (`SERVICE_CHANGE_CONFIG` or `WRITE_DAC`).
- **Over-privileged MSI policies and service tokens** (`AlwaysInstallElevated`, `SeImpersonatePrivilege`).

---

## Hunting Unquoted Service Paths & Weak Service ACLs

When `CreateProcess` receives an unquoted path such as `C:\Program Files\Starlight Agent\bin\agent svc.exe` (with no surrounding quotes), Windows splits on spaces from left to right and probes `C:\Program.exe`, then `C:\Program Files\Starlight.exe`, before reaching the intended executable. An unquoted path only becomes exploitable if a non-admin user can write to one of those intermediate directories.

```powershell
# Enumerate non-Windows services with spaces in an unquoted ImagePath
Get-CimInstance Win32_Service |
  Where-Object {
    $_.PathName -and
    $_.PathName -notmatch '^"' -and
    $_.PathName -match ' ' -and
    $_.PathName -notmatch '^C:\\Windows\\'
  } |
  Select-Object Name, StartMode, StartName, PathName
```

If that query returns a path like `C:\Program Files\Starlight Agent\bin\agent svc.exe` running as `LocalSystem`, check whether standard groups (`Users`, `Authenticated Users`, `Everyone`) hold write or modify rights on any intermediate folder (`C:\`, `C:\Program Files\Starlight Agent\`) or on the service's SCM descriptor itself:

```powershell
# Inspect directory ACLs along the path and check SCM / registry permissions
icacls "C:\Program Files\Starlight Agent"
sc.exe sdshow StarlightAgent
Get-Acl "HKLM:\SYSTEM\CurrentControlSet\Services\StarlightAgent" |
  Select-Object -ExpandProperty Access |
  Where-Object { $_.IdentityReference -match 'Users|Authenticated|Everyone' } |
  Format-Table IdentityReference, RegistryRights, AccessControlType
```

If `sc.exe sdshow` grants `DC` (`SERVICE_CHANGE_CONFIG`) or `WD` (`WRITE_DAC`) to `AU` (`Authenticated Users`) or `BU` (`Builtin\Users`), a local user could reconfigure `binPath` directly via `sc.exe config` even when the binary path is properly quoted.

---

## Registry Policy & Token Privilege Auditing

Beyond individual services, two host-wide settings frequently elevate low-privileged shells in lab environments:

1. **`AlwaysInstallElevated`:** If set to `1` in **both** `HKLM` and `HKCU`, Windows Installer runs any `.msi` package as `SYSTEM` regardless of the caller's privileges.
2. **Token Impersonation Privileges:** Service accounts (like IIS `AppPool` or `MSSQLSERVER`) often hold `SeImpersonatePrivilege` or `SeAssignPrimaryTokenPrivilege`. If an attacker compromises that web/DB service account, they can abuse named-pipe or COM impersonation to reach `SYSTEM`.

```cmd
:: Check AlwaysInstallElevated in both machine and user hives
reg query HKLM\SOFTWARE\Policies\Microsoft\Windows\Installer /v AlwaysInstallElevated
reg query HKCU\SOFTWARE\Policies\Microsoft\Windows\Installer /v AlwaysInstallElevated

:: Inspect current token privileges
whoami /priv
```

Sample `whoami /priv` output on an IIS service worker context:

```text
Privilege Name                Description                               State
============================= ========================================= ========
SeAssignPrimaryTokenPrivilege Replace a process level token             Disabled
SeIncreaseQuotaPrivilege      Adjust memory quotas for a process        Disabled
SeImpersonatePrivilege        Impersonate a client after authentication Enabled
```

---

## Remediation & Blue-Team Verification

Once identified, fixing these findings permanently requires locking down both deployment scripts and Group Policy baselines:

```powershell
# Safely quote an unquoted service ImagePath in the registry and verify
$svcKey = "HKLM:\SYSTEM\CurrentControlSet\Services\StarlightAgent"
$current = (Get-ItemProperty -Path $svcKey -Name ImagePath).ImagePath
if ($current -notmatch '^"') {
    Set-ItemProperty -Path $svcKey -Name ImagePath -Value "`"$current`""
}
(Get-CimInstance Win32_Service -Filter "Name='StarlightAgent'").PathName
```

### Hardening Checklist
- **Quote all service paths:** Wrap `ImagePath` strings in double quotes inside MSI installers, Ansible/DSC playbooks, and `sc.exe create` scripts.
- **Tighten directory and registry ACLs:** Ensure only `Administrators` and `SYSTEM` have `Modify`/`Write` access to application install roots and `HKLM\SYSTEM\CurrentControlSet\Services\*`.
- **Disable `AlwaysInstallElevated`:** Enforce `0` (or remove the policy key) via GPO across all workstations and member servers.
- **Isolate service accounts:** Run custom services under **Group Managed Service Accounts (gMSA)** or minimal virtual accounts (`NT SERVICE\<Name>`) instead of `LocalSystem`, and alert via Sysmon Event IDs 1/13 when `services` registry keys or `System32` siblings are modified.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
