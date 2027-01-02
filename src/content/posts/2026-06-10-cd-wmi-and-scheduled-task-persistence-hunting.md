---
title: "CyberDefenders — Hunting Windows Persistence: WMI Subscriptions & Tasks"
description: "Auditing Sysmon Events 19/20/21 and TaskScheduler logs for stealth persistence — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-07-01"
slug: "cd-wmi-and-scheduled-task-persistence-hunting"
category: "Forensics"
series: "blueteam"
seriesOrder: 17
difficulty: "Intermediate"
tags: ["cyberdefenders", "forensics", "windows-logs", "sysmon"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ Initial access is temporary unless an adversary plants a reliable mechanism to survive reboots and credential rotations. On Windows endpoints, two of the quietest mechanisms are **WMI Permanent Event Subscriptions** (which live inside the CIM repository rather than as standalone binaries on disk) and **Scheduled Tasks** (including hidden or COM-handler-backed tasks). In this CyberDefenders hunting guide, we'll trace both using Sysmon Event IDs `19`/`20`/`21`, Security `4698`, and `TaskScheduler/Operational`.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## 1. The WMI Persistence Triad: Sysmon Events 19, 20 & 21

Windows Management Instrumentation allows administrators—and attackers with `SYSTEM` or local admin rights—to register permanent event subscriptions in the `root\subscription` namespace. Three CIM objects must be bound together for persistence to fire:

1. **`__EventFilter` (Sysmon Event ID 19):** A WQL query defining *when* the payload triggers—commonly `Win32_PerfFormattedData_PerfOS_System` (`SystemUpTime >= 120`) or `__InstanceCreationEvent` on `Win32_LogonSession`.
2. **`CommandLineEventConsumer` or `ActiveScriptEventConsumer` (Sysmon Event ID 20):** The actual payload (`CommandLineTemplate` or inline VBScript/JScript `ScriptText`).
3. **`__FilterToConsumerBinding` (Sysmon Event ID 21):** Links the filter instance to the consumer instance so `WmiPrvSE.exe` executes it automatically as `SYSTEM`.

Below is a PowerShell inspection snippet for live triage and a representative Sysmon Event ID 20 payload caught in an incident log:

```powershell
# Inspect all active permanent WMI subscription objects in root\subscription
$ns = "root\subscription"
Get-CimInstance -Namespace $ns -ClassName __EventFilter | Select-Object Name, Query, EventNamespace
Get-CimInstance -Namespace $ns -ClassName CommandLineEventConsumer | Select-Object Name, ExecutablePath, CommandLineTemplate
Get-CimInstance -Namespace $ns -ClassName ActiveScriptEventConsumer | Select-Object Name, ScriptingEngine, ScriptText
Get-CimInstance -Namespace $ns -ClassName __FilterToConsumerBinding | Select-Object Filter, Consumer
```

```xml
<Event xmlns="http://schemas.microsoft.com/win/2004/08/events/event">
  <System><EventID>20</EventID></System>
  <EventData>
    <Data Name="EventType">WmiConsumerEvent</Data>
    <Data Name="UtcTime">2026-06-18 14:07:51.112</Data>
    <Data Name="Operation">Created</Data>
    <Data Name="User">NT AUTHORITY\SYSTEM</Data>
    <Data Name="Name">UpdaterSyncConsumer</Data>
    <Data Name="Type">Command Line</Data>
    <Data Name="Destination">"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" -NoP -W Hidden -Enc SQBFAFgAIAAoAE4AZQB3AC0ATwBiAGoAZQBjAHQAIABOAGUAdAAuAFcAZQBiAEMAbABpAGUAbgB0ACkA...</Data>
  </EventData>
</Event>
```

Because legitimate enterprise software rarely creates new `CommandLineEventConsumer` or `ActiveScriptEventConsumer` instances outside initial deployment, **every** Sysmon 19/20/21 creation event warrants immediate review.

---

## 2. Hunting Stealthy Scheduled Tasks (`4698`, `4702`, `106`, `140`)

Scheduled tasks remain a favorite because defenders often look only at `schtasks /query` output and miss stealth techniques:
- **SD deletion ("GhostTask"):** Deleting the `SD` (Security Descriptor) registry value under `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Schedule\TaskCache\Tree\<TaskName>` hides the task from `schtasks.exe` and Task Scheduler GUI while the task still executes on schedule.
- **COM Handler tasks:** Instead of an `<Exec>` `<Command>`, the task XML specifies `<ComHandler><ClassId>{...}</ClassId></ComHandler>`, loading an arbitrary DLL registered under `HKCU\Software\Classes\CLSID\{...}\InprocServer32` without spawning `cmd.exe` or `powershell.exe`.

To catch both normal and stealth tasks, parse **Security Event ID 4698** (task created) and **4702** (task updated), which embed the full task XML inside `TaskContent`:

```powershell
# Extract task metadata, Exec commands, and COM Handler CLSIDs from Security 4698
Get-WinEvent -FilterHashtable @{ Path = ".\Security.evtx"; Id = 4698 } | ForEach-Object {
    $ev = [xml]$_.ToXml()
    $taskName = ($ev.Event.EventData.Data | Where-Object Name -eq 'TaskName').'#text'
    $subject  = ($ev.Event.EventData.Data | Where-Object Name -eq 'SubjectUserName').'#text'
    [xml]$taskXml = ($ev.Event.EventData.Data | Where-Object Name -eq 'TaskContent').'#text'

    [PSCustomObject]@{
        TimeCreated = $_.TimeCreated.ToUniversalTime().ToString("o")
        SubjectUser = $subject
        TaskName    = $taskName
        RunAsUser   = $taskXml.Task.Principals.Principal.UserId
        Hidden      = $taskXml.Task.Settings.Hidden
        ExecCommand = $taskXml.Task.Actions.Exec.Command
        ExecArgs    = $taskXml.Task.Actions.Exec.Arguments
        ComClsid    = $taskXml.Task.Actions.ComHandler.ClassId
    }
} | Format-List
```

If `Security.evtx` rolled over, pivot to `Microsoft-Windows-TaskScheduler/Operational.evtx`: **Event ID 106** records task registration, **140** records updates, **141** records deletion (useful when an attacker cleans up a one-shot task), and **200/201** record actual action execution and exit code.

---

## 3. Correlating Persistence Detections in Sigma

Combining LOLBin parents, user-writable paths, and WMI/Task creation yields high-precision SIEM alerts with minimal false positives:

```yaml
title: Suspicious Scheduled Task or WMI Persistence Payload
status: experimental
logsource:
  product: windows
  service: security
detection:
  selection_task:
    EventID:
      - 4698
      - 4702
    TaskContent|contains:
      - '\Users\Public\'
      - '\ProgramData\'
      - '\AppData\'
      - 'mshta'
      - 'rundll32'
      - '-enc'
      - 'FromBase64String'
  condition: selection_task
level: high
```

When triaging a suspect disk image offline (without live event logs), compare the filenames under `C:\Windows\System32\Tasks\` against `SOFTWARE\Microsoft\Windows NT\CurrentVersion\Schedule\TaskCache\Tree\` and inspect `C:\Windows\System32\wbem\Repository\OBJECTS.DATA` with `PyWMIPersistenceFinder.py` to recover deleted or dormant WMI consumers.

---

## 4. Safe Eradication & Hardening Checklist

- **Clean all three WMI objects:** Removing only `__FilterToConsumerBinding` leaves the payload orphaned inside `OBJECTS.DATA`; purge the binding, filter, and consumer together in `root\subscription`.
- **Audit `TaskCache\Tree` ACL mismatches:** Alert on registry writes deleting `SD` values under `Schedule\TaskCache\Tree` and verify any non-Microsoft `ComHandler` CLSIDs in `HKCU\Software\Classes\CLSID`.
- **Enable Object Access & TaskScheduler logging:** Ensure `Audit Other Object Access Events` (for `4698`/`4702`) and `Microsoft-Windows-TaskScheduler/Operational` are forwarded to your SIEM before an incident occurs.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/behemoth/sui.gif)
