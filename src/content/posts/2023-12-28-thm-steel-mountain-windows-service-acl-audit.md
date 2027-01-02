---
title: "TryHackMe — Steel Mountain: Auditing Unquoted Windows Service Paths & ACLs"
description: "Quoting service binary paths and locking Program Files write permissions — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-02-04"
slug: "thm-steel-mountain-windows-service-acl-audit"
category: "Linux"
series: "tryhackme"
seriesOrder: 19
difficulty: "Beginner"
tags: ["tryhackme", "priv-esc", "windows-logs", "blue-team"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 5
---

On Windows, `CreateProcess()` treats a space inside an unquoted `ImagePath` as a potential separator between executable and arguments. That single API quirk turns a missing pair of double quotes in a `LocalSystem` registry key into an active hunt for `C:\Program.exe` on every service start. In TryHackMe's **Steel Mountain**, that exact registry oversight pairs with weak NTFS permissions to hand over `NT AUTHORITY\SYSTEM` without touching a single kernel exploit.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## The Two-Stage Failure: Rejetto HFS 2.3 Meets Weak Service Hygiene

The initial foothold in Steel Mountain comes from an outdated **Rejetto HTTP File Server (HFS 2.3)** listening on TCP `8080`, vulnerable to **CVE-2014-6287**. That vulnerability is itself a classic parser mismatch: Rejetto's Delphi/Pascal handler checked the `search` query parameter for dangerous template symbols up to the first null byte (`\x00` / `%00`), treating it like a C-style null-terminated string, while the length-aware macro evaluator downstream read the entire raw string and executed `{exec|...}` commands as the local user (`bill`).

Even though this post lives under the mixed-fleet sysadmin track, auditing Windows Service Control Manager (SCM) paths and NTFS permissions is core blue-team hygiene. Enterprise compromises frequently pivot through forgotten utility servers or jump hosts running third-party "optimization," print, or backup agents under `LocalSystem`—software that nobody realized held full host privileges or exposed writable installation directories to ordinary local users.

---

## How `CreateProcess` Resolves Unquoted `ImagePath` Strings

When the SCM starts a service, it passes the registry `ImagePath` string to `CreateProcessAsUserW()` with `lpApplicationName` set to `NULL`. Whenever `lpCommandLine` does not begin with a quotation mark (`"`), Windows cannot tell where the binary ends and CLI flags begin—so it probes candidate paths left-to-right at every whitespace boundary, appending `.exe` and checking for a regular file (ignoring directories):

```text
Unquoted ImagePath:
C:\Program Files (x86)\IObit\Advanced SystemCare\ASCService.exe

Windows resolution order:
1. C:\Program.exe                                          (checked first)
2. C:\Program Files.exe                                    (checked second)
3. C:\Program Files (x86)\IObit\Advanced.exe               (hijackable if IObit\ is writable!)
4. C:\Program Files (x86)\IObit\Advanced SystemCare\ASCService.exe
```

Notice two critical nuances here. First, an unquoted path **alone** is not exploitable unless a low-privileged user holds **Write / Modify** permissions on one of those intermediate directories (`C:\`, `C:\Program Files (x86)\`, or `C:\Program Files (x86)\IObit\`). By default on modern Windows, standard users cannot write to `C:\` or `C:\Program Files (x86)\`, which is why the broken ACL inside `IObit\` is what turns a messy registry entry into privilege escalation. Second, the inverse trap is equally dangerous: if `BUILTIN\Users` can write inside `C:\Program Files (x86)\IObit\`, even a *properly quoted* path does not protect you from direct binary replacement or DLL search-order hijacking inside that folder.

Also check service permissions themselves (`sc.exe sdshow <ServiceName>`): if a low-privileged user holds `SERVICE_CHANGE_CONFIG` (`DC`) rights on a service object, they can rewrite `ImagePath` directly regardless of folder ACLs or quotes.

---

## Auditing Services and NTFS ACLs with Built-in Tools

You do not need external binaries to inventory unquoted service paths during an audit. PowerShell queries WMI/CIM directly, filtering out already-quoted paths and single-segment binaries:

```powershell
Get-CimInstance -ClassName Win32_Service |
  Where-Object {
    $_.PathName -and
    $_.PathName -notmatch '^\s*"' -and
    $_.PathName -match '^\s*[A-Za-z]:\\.*\s+.*\.exe'
  } |
  Select-Object Name, StartMode, StartName, PathName |
  Format-List
```

Once a candidate like `AdvancedSystemCareService9` surfaces, verify both the SCM config (`sc.exe qc`) and the NTFS discretionary ACL (`icacls`) across *every* ancestor folder back to `C:\`—because altered root ACLs on `C:\` sometimes allow `Authenticated Users` to create top-level files:

```text
C:\> sc.exe qc AdvancedSystemCareService9
        TYPE               : 10  WIN32_OWN_PROCESS
        START_TYPE         : 2   AUTO_START
        BINARY_PATH_NAME   : C:\Program Files (x86)\IObit\Advanced SystemCare\ASCService.exe
        SERVICE_START_NAME : LocalSystem

C:\> icacls "C:\Program Files (x86)\IObit"
C:\Program Files (x86)\IObit BUILTIN\Users:(OI)(CI)(W)
                             NT AUTHORITY\SYSTEM:(OI)(CI)(F)
                             BUILTIN\Administrators:(OI)(CI)(F)
```

In `icacls` output, `(OI)(CI)(W)` means Object Inherit + Container Inherit + Write access. Granting `BUILTIN\Users` write permission inside `IObit\` lets any standard user plant `Advanced.exe`, which `services.exe` executes as `LocalSystem` on the next service restart or reboot.

---

## Fixing Both Halves: Registry Quoting, ACL Tightening & Service SIDs

Always remediate both the registry string and the underlying NTFS permissions. When scripting registry quotes in bulk, watch out for real-world edge cases: paths starting with `\SystemRoot\...` or service arguments containing spaces (`-k LocalService` or quoted config paths) must keep flags outside the binary quotes, so preview changes before writing:

```powershell
# Safely quote unquoted drive-letter ImagePath values while preserving trailing flags
$servicesKey = "HKLM:\SYSTEM\CurrentControlSet\Services"
Get-ChildItem $servicesKey | ForEach-Object {
  $img = (Get-ItemProperty $_.PSPath -Name ImagePath -ErrorAction SilentlyContinue).ImagePath
  if ($img -and $img -notmatch '^"' -and $img -match '^([A-Za-z]:\\[^"]*?\.exe)(\s+.*)?$') {
    $fixed = "`"$($Matches[1])`"$($Matches[2])"
    Write-Host "Updating $($_.PSChildName): $fixed"
    Set-ItemProperty -Path $_.PSPath -Name ImagePath -Value $fixed
  }
}

# Remove excessive BUILTIN\Users write permissions on custom Program Files folders
icacls "C:\Program Files (x86)\IObit" /remove:g "BUILTIN\Users" /T
```

Beyond quoting, configure custom services to run under a dedicated **Virtual Account** (`NT SERVICE\<ServiceName>`) with `ServiceSidType` set to `Restricted` (`sc.exe sidtype <Name> restricted`) instead of `LocalSystem`. Enabling a restricted service SID appends a write-restricted token to the process so that even if a third-party binary is exploited, it cannot modify objects owned by `Authenticated Users` or `BUILTIN\Users` unless explicitly granted access. For read-only verification during audits without dropping test files, Sysinternals `accesschk.exe -uwcqv "Authenticated Users" *` and `accesschk.exe -udqw "Users" "C:\Program Files (x86)"` surface both weak service DACLs and writable program directories in seconds. Finally, retire ad-hoc tools like Rejetto HFS and legacy desktop optimizers from server builds altogether.

---

## Catching Hijacked Services in Windows Telemetry

Monitor Windows Security Event `4697` / System Event `7045` (new or modified service installations) alongside Sysmon Event ID `1` (process creation) and Event ID `11` (file creation in `C:\` or `C:\Program Files*`) for classic space-truncated binary execution:

```yaml
title: Potential Unquoted Service Path Binary Execution
status: stable
logsource:
  category: process_creation
  product: windows
detection:
  selection_parent:
    ParentImage|endswith: '\services.exe'
  selection_binary:
    Image|re: '^C:\\Program( Files( \(x86\))?)?\.exe$'
  condition: selection_parent and selection_binary
level: high
```

Pairing that detection with periodic `icacls` drift scans across `C:\` and `C:\Program Files*` catches permission regressions before an attacker ever restarts a service.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)
