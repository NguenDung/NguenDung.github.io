---
title: "CyberDefenders — Detecting Credential Access: Sysmon Event ID 10 & PPL"
description: "Filtering GrantedAccess masks targeting lsass.exe and enforcing RunAsPPL — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-06-25"
slug: "cd-lsass-access-detection-sysmon-event-10"
category: "Forensics"
series: "blueteam"
seriesOrder: 16
difficulty: "Intermediate"
tags: ["cyberdefenders", "forensics", "sysmon", "blue-team"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 5
---

Yahallo — **SuiiKawaii** here! 👋✨ Credential dumping against `lsass.exe` is one of the fastest ways an intruder pivots from a single compromised workstation to domain-wide access, and it leaves crystal-clear telemetry when Sysmon is tuned properly. In this walkthrough of **CyberDefenders — Detecting Credential Access: Sysmon Event ID 10 & PPL**, we'll dissect `GrantedAccess` bitmasks, `CallTrace` anomalies, and how `RunAsPPL` cuts off user-mode memory reads at the kernel boundary.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## 1. Why LSASS Handle Telemetry Matters

Windows stores active authentication material—Kerberos tickets, NTLM hashes, and cached domain credentials—inside the Local Security Authority Subsystem Service (`C:\Windows\System32\lsass.exe`). Whether an attacker runs an out-of-the-box dumper, triggers `comsvcs.dll`'s `MiniDump` export via `rundll32.exe`, or duplicates an existing handle from another process, user-mode credential extraction must obtain a process handle with read permissions against LSASS.

Sysmon **Event ID 10 (`ProcessAccess`)** hooks kernel process-handle creation via `ObRegisterCallbacks` and records:
- `SourceImage` and `SourceProcessGUID`: the caller requesting the handle.
- `TargetImage`: `C:\Windows\System32\lsass.exe`.
- `GrantedAccess`: the hexadecimal access mask ultimately granted by the kernel.
- `CallTrace`: the user-mode and kernel-mode return address stack at the moment `NtOpenProcess` was invoked.

---

## 2. Anatomy of `GrantedAccess` Masks & `CallTrace`

Not every handle opened to `lsass.exe` is malicious. Legitimate components like `svchost.exe`, `csrss.exe`, `taskmgr.exe`, and Endpoint Detection & Response (EDR) agents routinely query LSASS status with minimal masks such as `0x1000` (`PROCESS_QUERY_LIMITED_INFORMATION`) or `0x0400` (`PROCESS_QUERY_INFORMATION`).

The critical bit to watch is **`0x0010` (`PROCESS_VM_READ`)**, often combined with query or duplication rights:

| `GrantedAccess` Mask | Decoded Rights | Typical Context |
|---|---|---|
| `0x1010` | `PROCESS_VM_READ \| PROCESS_QUERY_LIMITED_INFORMATION` | Minimal-footprint dumpers, `nanodump`-style tools |
| `0x1410` | `PROCESS_VM_READ \| PROCESS_QUERY_INFORMATION \| PROCESS_VM_OPERATION` | `ProcDump` / `Process Explorer` memory dumps |
| `0x1438` / `0x143a` | `VM_READ \| VM_WRITE \| VM_OPERATION \| QUERY_INFO \| DUP_HANDLE` | Classic Mimikatz `sekurlsa::logonpasswords` |
| `0x1fffff` | `PROCESS_ALL_ACCESS` | `comsvcs.dll` `MiniDump` or unmasked `OpenProcess` |
| `0x0040` | `PROCESS_DUP_HANDLE` | Handle-hijacking tools borrowing an existing `lsass` handle |

Below is a representative Sysmon Event ID 10 record captured when `rundll32.exe` invokes `comsvcs.dll` `MiniDump` against LSASS:

```xml
<Event xmlns="http://schemas.microsoft.com/win/2004/08/events/event">
  <System>
    <Provider Name="Microsoft-Windows-Sysmon" Guid="{5770385F-C22A-43E0-BF4C-06F5698FFBD9}"/>
    <EventID>10</EventID>
  </System>
  <EventData>
    <Data Name="UtcTime">2026-06-12 09:14:22.418</Data>
    <Data Name="SourceImage">C:\Windows\System32\rundll32.exe</Data>
    <Data Name="TargetImage">C:\Windows\System32\lsass.exe</Data>
    <Data Name="GrantedAccess">0x1fffff</Data>
    <Data Name="CallTrace">C:\Windows\SYSTEM32\ntdll.dll+9d4e4|C:\Windows\System32\KERNELBASE.dll+2c110|C:\Windows\System32\comsvcs.dll+17a84|C:\Windows\System32\rundll32.exe+3210</Data>
  </EventData>
</Event>
```

Notice the `CallTrace` chain: `comsvcs.dll` sits directly behind `KERNELBASE.dll` and `ntdll.dll`. In custom loaders that use direct syscalls or unbacked shellcode, you will instead see `UNKNOWN(<address>)` frames in `CallTrace`—an immediate high-confidence signal regardless of `SourceImage` spoofing.

---

## 3. Triaging & Filtering Noise with PowerShell and Sigma

When hunting through `.evtx` exports in a CyberDefenders lab, start by extracting Event ID 10 records targeting `lsass.exe` and checking bit `0x10` (`PROCESS_VM_READ`) or `0x40` (`PROCESS_DUP_HANDLE`):

```powershell
$evtx = ".\Sysmon-Operational.evtx"
Get-WinEvent -FilterHashtable @{ Path = $evtx; Id = 10 } | ForEach-Object {
    $xml = [xml]$_.ToXml()
    $d = @{}
    foreach ($n in $xml.Event.EventData.Data) { $d[$n.Name] = $n.'#text' }
    if ($d.TargetImage -like '*\lsass.exe') {
        $mask = [Convert]::ToInt32($d.GrantedAccess, 16)
        if (($mask -band 0x10) -or ($mask -band 0x40)) {
            [PSCustomObject]@{
                UtcTime       = $d.UtcTime
                SourceImage   = $d.SourceImage
                GrantedAccess = $d.GrantedAccess
                CallTraceTop  = ($d.CallTrace -split '\|')[0..2] -join ' <- '
            }
        }
    }
} | Format-Table -AutoSize
```

To operationalize that triage logic in a SIEM without drowning analysts in AV/EDR noise, pair `GrantedAccess` suffix/mask matching with strict full-path exclusions and `CallTrace` checks for `UNKNOWN` frames:

```yaml
title: Suspicious Process Access to LSASS Memory
status: stable
logsource:
  category: process_access
  product: windows
detection:
  selection_target:
    TargetImage|endswith: '\lsass.exe'
  selection_mask:
    GrantedAccess|endswith:
      - '10'
      - '38'
      - '3a'
      - '1fff'
  filter_legit_system:
    SourceImage:
      - 'C:\Windows\System32\csrss.exe'
      - 'C:\Windows\System32\wininit.exe'
      - 'C:\Windows\System32\services.exe'
      - 'C:\ProgramData\Microsoft\Windows Defender\Platform\*\MsMpEng.exe'
  condition: selection_target and selection_mask and not filter_legit_system
level: high
```

Never exclude by filename alone (such as `svchost.exe` without `C:\Windows\System32\`), because attackers frequently drop binaries into `C:\Users\Public\` or `C:\ProgramData\` using legitimate-looking names, or inject into a suspended `svchost.exe`.

---

## 4. Enforcing LSA Protection (`RunAsPPL`) & Credential Guard

Detection catches active attempts, but **LSA Protection (`RunAsPPL`)** stops standard user-mode memory reads altogether. When `RunAsPPL` is enabled, `lsass.exe` launches as a **Protected Process Light** at protection level `PsProtectedSignerLsa-Light`. Even a local administrator with `SeDebugPrivilege` cannot open `lsass.exe` with `PROCESS_VM_READ` unless the calling binary carries a matching Microsoft-signed PPL certificate.

Roll it out safely in two stages—Audit mode first (`RunAsPPL = 2` on Windows 11 22H2+ / Server 2022+ or check LSA events `3065`/`3066`), then Enforce (`RunAsPPL = 1`):

```powershell
# Inspect current LSA protection and Credential Guard state
reg query "HKLM\SYSTEM\CurrentControlSet\Control\Lsa" /v RunAsPPL
reg query "HKLM\SYSTEM\CurrentControlSet\Control\Lsa" /v LsaCfgFlags

# Enforce RunAsPPL (1 = enabled without UEFI lock, or configure via Group Policy for UEFI lock)
reg add "HKLM\SYSTEM\CurrentControlSet\Control\Lsa" /v RunAsPPL /t REG_DWORD /d 1 /f

# Verify active protection level and blocked unsigned DLL/driver loads in Event Viewer
Get-WinEvent -FilterHashtable @{
    LogName = 'Microsoft-Windows-CodeIntegrity/Operational'
    Id      = 3033, 3063
} -MaxEvents 10 | Select-Object TimeCreated, Id, Message
```

Pair `RunAsPPL` with **Windows Defender Credential Guard** (`LsaCfgFlags = 1`) so NTLM hashes and Kerberos TGTs live inside an isolated `LsaIso.exe` VBS container, ensuring that even kernel-level memory scraping yields nothing usable.

---

## 5. Defender Wrap-Up

- **Look at the bitmask, not just `0x1fffff`:** Tools using `0x1010` or `0x0040` bypass naive `PROCESS_ALL_ACCESS` rules.
- **Inspect `CallTrace`:** `comsvcs.dll`, `dbghelp.dll`, or `UNKNOWN` memory frames immediately separate credential dumpers from normal OS telemetry.
- **Verify `RunAsPPL` + Credential Guard:** Audit Event IDs `3033`/`3063` first so legacy third-party LSA plugins don't break authentication, then enforce with UEFI lock.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
