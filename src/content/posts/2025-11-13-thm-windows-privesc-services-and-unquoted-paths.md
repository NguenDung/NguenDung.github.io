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
readingTime: 6
---

Open Process Monitor during a Windows boot on an older application server and you will often catch `services.exe` probing `C:\Program.exe` before it ever reaches the real agent binary. That quirk is not a bug in Process Monitor—it is the Win32 `CreateProcess` path parser doing exactly what its legacy specification says when an installer writes an unquoted `ImagePath` containing spaces. In TryHackMe's Windows PrivEsc rooms, that single packaging oversight sits right beside weak service ACLs, writable registry keys, `AlwaysInstallElevated`, and `SeImpersonatePrivilege` as the fastest path from a low-privileged shell to `NT AUTHORITY\SYSTEM`.

![Suisei Intro](/assets/images/natas/suipad.gif)

---

## How the Service Control Manager Resolves ImagePath

Windows services live under the Service Control Manager (`services.exe`), which reads each service's configuration from `HKLM\SYSTEM\CurrentControlSet\Services\<ServiceName>` and launches the target executable via `CreateProcessAsUserW` under the configured account (`LocalSystem`, `LocalService`, or a custom service user). Whenever `ImagePath` is unquoted and contains whitespace outside `C:\Windows\`, Windows walks left to right across every space boundary to disambiguate the executable path from command-line arguments:

```text
ImagePath: C:\Program Files\Starlight Agent\bin\agent svc.exe
             │              │                  │
             ▼              ▼                  ▼
  [1] C:\Program.exe   (checked first — fails if C:\ is read-only)
  [2] C:\Program Files\Starlight.exe   (checked second — hijacked if folder is writable!)
  [3] C:\Program Files\Starlight Agent\bin\agent.exe
  [4] C:\Program Files\Starlight Agent\bin\agent svc.exe   (intended binary)
```

Notice why hardening only the final `bin\` directory is insufficient: if a non-administrative group (`BUILTIN\Users`, `Authenticated Users`, or `Everyone`) holds write or create-file permissions on **any** intermediate directory (`C:\` or `C:\Program Files\Starlight Agent\`), an unprivileged user can drop `Starlight.exe` there and wait for the service to start.

---

## Auditing Unquoted Paths, Folder ACLs, and SCM SDDL Descriptors

Start by querying WMI/CIM for non-Windows services whose `PathName` lacks leading quotes and contains spaces, then check directory ACLs along every path segment:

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

Even when `ImagePath` is properly quoted, weak permissions on the executable itself, its parent folder, the registry key, or the SCM security descriptor still break the trust boundary. Audit all three layers together:

```powershell
# 1. Check filesystem permissions on the install root and binary
icacls "C:\Program Files\Starlight Agent"
icacls "C:\Program Files\Starlight Agent\bin\agent svc.exe"

# 2. Inspect the Service Control Manager DACL (SDDL)
sc.exe sdshow StarlightAgent

# 3. Audit registry ACLs on the service key itself
Get-Acl "HKLM:\SYSTEM\CurrentControlSet\Services\StarlightAgent" |
  Select-Object -ExpandProperty Access |
  Where-Object { $_.IdentityReference -match 'Users|Authenticated|Everyone' } |
  Format-Table IdentityReference, RegistryRights, AccessControlType
```

Reading `sc.exe sdshow` output requires knowing a handful of SDDL right codes. A safe descriptor grants `AU` (Authenticated Users) or `IU` (Interactive Users) only read/query rights (`CC`, `LC`, `SW`, `LO`, `CR`, `RC`), while reserving modification rights for `SY` (`LocalSystem`) and `BA` (`Builtin\Administrators`). If you spot any of these rights granted to `AU`, `BU`, `WD` (`Everyone`), or `SU` (`Service Users`), local escalation is trivial:

- **`DC` (`SERVICE_CHANGE_CONFIG`):** Lets the caller rewrite `binPath` directly via `sc.exe config StarlightAgent binPath= ...`.
- **`WD` (`WRITE_DAC`) or `WO` (`WRITE_OWNER`):** Lets a low-privileged user grant themselves `DC` and `RP` (`SERVICE_START`) on the service descriptor.
- **`SetValue` / `FullControl` on the registry key:** Allows editing `ImagePath` directly in `HKLM`, achieving the same result after a service restart even if `sc.exe sdshow` looks locked down.

---

## Policy Traps & Windows Token Impersonation Mechanics

Beyond per-service misconfigurations, two host-wide patterns routinely turn standard shells or compromised web/database workers into `SYSTEM`:

1. **`AlwaysInstallElevated`:** Windows Installer (`msiexec.exe`) checks this value in **both** `HKLM` and `HKCU`. Only when **both** keys equal `1` will Windows Installer launch an elevated server process (`NT AUTHORITY\SYSTEM`) to execute custom actions inside any user-supplied `.msi` file.
2. **Token Impersonation (`SeImpersonatePrivilege` / `SeAssignPrimaryTokenPrivilege`):** Service accounts such as `IIS APPPOOL\DefaultAppPool`, `NETWORK SERVICE`, or `NT SERVICE\MSSQLSERVER` hold `SeImpersonatePrivilege` by design so they can act on behalf of authenticated clients. Under the hood, if a process holding `SeImpersonatePrivilege` coerces a `SYSTEM` component (for example via a named pipe or local DCOM/RPC callback) to authenticate to a listener it controls, the service calls `ImpersonateNamedPipeClient` and `CreateProcessWithTokenW` to spawn a new process using that captured `SYSTEM` token. `SeAssignPrimaryTokenPrivilege` is the sibling right that permits `CreateProcessAsUserW` directly with a duplicate primary token. Notice the architectural contrast with `LocalSystem`: `LocalSystem` already owns full machine privileges and maps to the computer account (`DOMAIN\HOST$`) on the network, whereas `LocalService` and `NetworkService` restrict local filesystem rights yet still retain `SeImpersonatePrivilege` unless explicitly stripped.

Audit both exposure surfaces immediately during host baselining:

```cmd
:: Both hives must return 0x1 for AlwaysInstallElevated to be exploitable
reg query HKLM\SOFTWARE\Policies\Microsoft\Windows\Installer /v AlwaysInstallElevated
reg query HKCU\SOFTWARE\Policies\Microsoft\Windows\Installer /v AlwaysInstallElevated

:: Inspect active privileges on the current process token
whoami /priv
```

Representative `whoami /priv` output inside an IIS worker context looks like this:

```text
Privilege Name                Description                               State
============================= ========================================= ========
SeAssignPrimaryTokenPrivilege Replace a process level token             Disabled
SeIncreaseQuotaPrivilege      Adjust memory quotas for a process        Disabled
SeImpersonatePrivilege        Impersonate a client after authentication Enabled
```

Note that `Disabled` in `whoami /priv` does not mean unavailable—a process can enable any privilege present in its token via `AdjustTokenPrivileges` before using it.

---

## Edge Cases That Mislead Assessments

When auditing or defending Windows services in production, watch for three subtle pitfalls:

- **Unstartable vulnerable services:** An unquoted path or writable `ImagePath` on a `Manual` service only triggers immediately if low-privileged users also hold `RP` (`SERVICE_START`) in `sc.exe sdshow`. If `StartMode` is `Auto`, however, any reboot or scheduled patch window still executes the hijacked binary as `SYSTEM`.
- **Environment variables and `PATH` DLL hijacking:** Even a properly quoted service binary can load an unsigned DLL from a writable directory listed early in the system `PATH` if the application calls `LoadLibrary` without a fully qualified path.
- **Hidden `NT SERVICE\` privileges:** Virtual service accounts (`NT SERVICE\<Name>`) isolate filesystem access better than `LocalSystem`, yet Windows still assigns `SeImpersonatePrivilege` to many service SIDs unless you explicitly strip unused privileges with `sc.exe privs` or verify the `RequiredPrivileges` registry multi-string under the service key.
- **Unrestricted `LoadLibrary` in `LocalSystem` services:** Even when both `ImagePath` and the service ACLs are completely hardened, a service binary running as `LocalSystem` that calls `LoadLibrary("plugin.dll")` without an absolute path falls back across the Windows DLL search order. If any directory listed early in the system-wide `PATH` variable was mistakenly granted `Users:(W)` by a third-party installer, dropping a malicious DLL there achieves the exact same `SYSTEM` execution on service startup.

---

## Remediation & Windows Detection Telemetry

Permanent hardening fixes both the installer packaging and the runtime identity:

```powershell
# Quote an unquoted service ImagePath safely and verify the updated CIM property
$svcKey = "HKLM:\SYSTEM\CurrentControlSet\Services\StarlightAgent"
$current = (Get-ItemProperty -Path $svcKey -Name ImagePath).ImagePath
if ($current -notmatch '^"') {
    Set-ItemProperty -Path $svcKey -Name ImagePath -Value "`"$current`""
}
(Get-CimInstance Win32_Service -Filter "Name='StarlightAgent'").PathName
```

### Production Hardening & Detection Checklist
- **Quote every `ImagePath`:** Fix MSI WiX/InstallShield templates, Ansible playbooks, and `sc.exe create` scripts so paths with spaces are always wrapped in quotes.
- **Lock down ACLs and GPOs:** Restrict `Modify`/`Write` on `Program Files` subdirectories and `HKLM\SYSTEM\CurrentControlSet\Services\*` to `Administrators` and `SYSTEM`, and disable `AlwaysInstallElevated` via Group Policy (`0` across both hives).
- **Minimize service tokens:** Migrate custom services from `LocalSystem` to **Group Managed Service Accounts (gMSA)** or virtual accounts (`NT SERVICE\<Name>`), and limit token privileges with `sc.exe privs <ServiceName> SeChangeNotifyPrivilege`.
- **Monitor service tampering in SIEM:** Alert on **Windows Event ID 7045** / **4697** (new service creation), **Sysmon Event ID 13** (registry writes to `Services\*\ImagePath`), and **Sysmon Event ID 1** where `services.exe` or `msiexec.exe` spawns `cmd.exe`, `powershell.exe`, or an unsigned binary outside `C:\Windows\System32\`.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)
