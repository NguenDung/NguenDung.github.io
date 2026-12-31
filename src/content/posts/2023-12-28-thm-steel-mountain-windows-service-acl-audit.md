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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ TryHackMe's **Steel Mountain** is a classic Windows privilege-escalation lab that teaches two high-value lessons at once: why outdated HTTP file servers give away an initial shell, and how a single missing pair of quotation marks in a Windows service registry key turns weak folder ACLs into `SYSTEM` execution.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Box Context & Initial Foothold Surface

In Steel Mountain, enumeration reveals a **Rejetto HTTP File Server (HFS 2.3)** instance running on TCP `8080`, vulnerable to **CVE-2014-6287** (null-byte macro parser injection in `search` parameters). Once inside the host as an unprivileged user (`bill`), local enumeration uncovers an installed optimization suite—**Advanced SystemCare 9**—whose background service runs as `LocalSystem` with an unquoted binary path under `C:\Program Files (x86)\IObit\`.

Even though our blog tracks this in the Linux/Sysadmin crossover track, auditing Windows service control manager (SCM) configurations and NTFS permissions is essential blue-team hygiene for mixed fleets. Many enterprise incidents start on forgotten Windows utility servers or jump boxes running third-party desktop maintenance software that nobody realized ran with `NT AUTHORITY\SYSTEM` privileges.

---

## Box 2 Context: Why Rejetto HFS & Unquoted Paths Compound

The initial access vector in Steel Mountain—**Rejetto HFS 2.3**—demonstrates why running ad-hoc HTTP file-sharing tools on internal servers creates immediate exposure. Any user who reaches TCP `8080` can abuse HFS's template macro parsing (`{exec|...}`) via a null byte in the `search` query string, gaining code execution under the account hosting HFS (here, `bill`). Once on the box, the escalation path does not rely on a kernel bug at all; it relies purely on how Windows resolves unquoted service binaries combined with permissive folder ACLs.

---

## How Windows Resolves Unquoted Service Binary Paths

When the Windows SCM launches a service, it passes the registry `ImagePath` string to `CreateProcessAsUser` (or `CreateProcess`). If `ImagePath` contains spaces **and is not enclosed in double quotes**, Windows cannot immediately distinguish where the executable path ends and command-line arguments begin. Consequently, `CreateProcess` probes candidate paths left-to-right at every whitespace boundary:

```text
Unquoted ImagePath:
C:\Program Files (x86)\IObit\Advanced SystemCare\ASCService.exe

Windows resolution order:
1. C:\Program.exe
2. C:\Program Files.exe
3. C:\Program Files (x86)\IObit\Advanced.exe
4. C:\Program Files (x86)\IObit\Advanced SystemCare\ASCService.exe
```

If an unprivileged user has **Write / Modify** permissions on *any* parent directory along those space-split candidates—such as `C:\` or `C:\Program Files (x86)\IObit\`—dropping a malicious binary named `Advanced.exe` intercepts service startup and executes under the service's account (`LocalSystem`), completely bypassing the legitimate `ASCService.exe`.

---

## Enumerating Vulnerable Services & Directory ACLs

In an authorized audit or lab check, you can identify every unquoted service path across a Windows host using PowerShell without third-party scripts:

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

Once a candidate like `AdvancedSystemCareService9` appears, inspect both the SCM configuration (`sc.exe qc`) and the NTFS discretionary ACL (`icacls`) on every parent folder up to the drive root:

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

Notice the smoking gun: `BUILTIN\Users:(OI)(CI)(W)` grants write access to standard users inside `IObit\`, making `C:\Program Files (x86)\IObit\Advanced.exe` writable before the legitimate binary ever runs.

---

## Remediation: Canonical Quoting & Tightening Program Files ACLs

A durable fix addresses **both** halves of the bug—quote every `ImagePath` containing spaces (preserving any trailing CLI flags outside the quotes) and lock down non-admin write permissions on the installation directory:

```powershell
# Safely quote unquoted service ImagePath values lacking arguments
$servicesKey = "HKLM:\SYSTEM\CurrentControlSet\Services"
Get-ChildItem $servicesKey | ForEach-Object {
  $img = (Get-ItemProperty $_.PSPath -Name ImagePath -ErrorAction SilentlyContinue).ImagePath
  if ($img -and $img -notmatch '^"' -and $img -match '^([A-Za-z]:\\[^"]*?\.exe)(.*)$') {
    $fixed = "`"$($Matches[1])`"$($Matches[2])"
    Write-Host "Updating $($_.PSChildName): $fixed"
    Set-ItemProperty -Path $_.PSPath -Name ImagePath -Value $fixed
  }
}

# Remove excessive BUILTIN\Users write permissions on custom Program Files folders
icacls "C:\Program Files (x86)\IObit" /remove:g "BUILTIN\Users" /T
```

---

## Detection Engineering & Telemetry

Even after remediation, blue teams should monitor for service-creation events (Windows Security `4697` / System `7045`) and Sysmon Event ID `1` process creations matching classic space-truncated binary names:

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

Pair this rule with periodic `icacls` drift checks across `C:\Program Files*` and `C:\` root, and eliminate legacy third-party system optimizers that install unquoted `LocalSystem` services altogether. Running services under Virtual Accounts (`NT SERVICE\<ServiceName>`) with `ServiceSidType` set to `Restricted` further ensures that even if a third-party updater misbehaves, it cannot write back into its own binary path or escalate across the host.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
