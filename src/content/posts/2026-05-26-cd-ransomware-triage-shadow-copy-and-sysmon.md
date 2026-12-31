---
title: "CyberDefenders — Ransomware Triage: Detecting vssadmin & Mass Encryption"
description: "Writing Sigma rules for Volume Shadow Copy deletion and rapid file renames — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-06-19"
slug: "cd-ransomware-triage-shadow-copy-and-sysmon"
category: "Forensics"
series: "blueteam"
seriesOrder: 15
difficulty: "Intermediate"
tags: ["cyberdefenders", "forensics", "sysmon", "windows-logs"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 🚨🔎 During a ransomware incident, minutes matter—and Volume Shadow Copy deletion combined with high-velocity file renames is one of the loudest early signals on Windows endpoints. In this CyberDefenders-style DFIR walkthrough, we triage Sysmon telemetry to reconstruct the attacker's recovery-inhibition sequence and translate our findings into durable Sigma detections.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Case Context & Telemetry Sources

In typical blue-team ransomware triage labs, you receive an exported Windows Event Log bundle (`Microsoft-Windows-Sysmon/Operational.evtx`, `Security.evtx`) captured from a compromised workstation. Three Sysmon Event IDs form the backbone of fast timeline reconstruction:

- **Event ID 1 (Process Creation):** Captures full `Image`, `CommandLine`, `ParentImage`, `User`, and `Hashes`—essential for spotting native Windows utilities abused to wipe backups.
- **Event ID 11 (FileCreate):** Records new files written to disk, revealing ransom notes (`README_RESTORE.txt`) and newly created encrypted copies.
- **Event ID 23 / 26 (FileDelete / FileDeleteDetected):** Logs rapid deletion of original plaintext files immediately after encrypted copies are written.

---

## Hunting Recovery Inhibition in Sysmon Event ID 1

Before encrypting user documents, ransomware operators disable native Windows recovery mechanisms so victims cannot roll back files via Previous Versions or System Restore. On a DFIR triage VM, we can query the archived EVTX directly with PowerShell `Get-WinEvent` to isolate suspicious child processes:

```powershell
# Triage archived Sysmon EVTX for shadow copy & boot recovery inhibition
$evtx = "C:\Evidence\Microsoft-Windows-Sysmon-Operational.evtx"
Get-WinEvent -FilterHashtable @{ Path = $evtx; Id = 1 } | ForEach-Object {
    $xml = [xml]$_.ToXml()
    $data = @{}
    foreach ($d in $xml.Event.EventData.Data) { $data[$d.Name] = $d.'#text' }
    if ($data.CommandLine -match 'vssadmin.*delete|shadowcopy.*delete|bcdedit.*recoveryenabled\s+no|wbadmin.*delete\s+catalog') {
        [PSCustomObject]@{
            UtcTime     = $data.UtcTime
            User        = $data.User
            ParentImage = $data.ParentImage
            CommandLine = $data.CommandLine
        }
    }
} | Format-Table -AutoSize
```

Inspecting the extracted timeline reveals a classic execution chain launched from an anomalous user-writable staging path (`C:\Users\Public\`):

```text
UtcTime                  User                  ParentImage                                  CommandLine
-------                  ----                  -----------                                  -----------
2026-06-14 03:18:04.219  CORP\m.tanaka         C:\Users\Public\svchost_upd.exe              cmd.exe /c vssadmin.exe delete shadows /all /quiet
2026-06-14 03:18:05.084  CORP\m.tanaka         C:\Users\Public\svchost_upd.exe              wmic.exe shadowcopy delete /nointeractive
2026-06-14 03:18:05.912  CORP\m.tanaka         C:\Users\Public\svchost_upd.exe              bcdedit.exe /set {default} recoveryenabled No
```

Every command carries the exact same parent (`C:\Users\Public\svchost_upd.exe`), giving us both the initial malicious binary path and the precise `UtcTime` (`03:18:04 UTC`) when encryption preparation started.

---

## Correlating Mass File Renames and Ransom Notes (EID 11 & 23)

Next, we pivot on `Image == C:\Users\Public\svchost_upd.exe` across Sysmon Event IDs 11 and 23 to measure file-modification velocity. Normal office applications touch a handful of files per second; a ransomware encryptor typically writes hundreds of encrypted files (`.locked`, `.enc`) and ransom notes within a 10-second window.

A quick Python triage script over JSONL-exported Sysmon events quantifies per-process burst behavior:

```python
import json
from collections import Counter, defaultdict

bursts = defaultdict(Counter)
ransom_notes = set()

with open("sysmon_events.jsonl", "r", encoding="utf-8") as fh:
    for line in fh:
        ev = json.loads(line)
        eid = ev.get("EventID")
        img = ev.get("Image", "")
        target = ev.get("TargetFilename", "")
        window = ev.get("UtcTime", "")[:18] + "0"  # 10-second bucket

        if eid == 11:
            bursts[(img, window)]["creates"] += 1
            if target.lower().endswith(("readme_restore.txt", "_how_to_decrypt.txt")):
                ransom_notes.add(target)
        elif eid in (23, 26):
            bursts[(img, window)]["deletes"] += 1

for (img, win), counts in bursts.most_common(5):
    if counts["creates"] >= 50 or counts["deletes"] >= 50:
        print(f"[ALERT] {win} | {img} | creates={counts['creates']} deletes={counts['deletes']}")
```

---

## Authoring High-Signal Sigma Detection Rules

Once validated against the forensic timeline, convert the recovery-inhibition pattern into a versioned **Sigma** rule for SIEM deployment, including explicit parent/command-line scoping to minimize noise from authorized IT backup scripts:

```yaml
title: Windows Volume Shadow Copy and Recovery Inhibition
id: 8c4d9f12-71a4-4e3b-9b22-6e19d4402b10
status: test
description: Detects common CLI commands used by ransomware to delete shadow copies or disable boot recovery.
logsource:
  category: process_creation
  product: windows
detection:
  selection_vss:
    Image|endswith: '\vssadmin.exe'
    CommandLine|contains|all:
      - 'delete'
      - 'shadows'
  selection_wmic:
    Image|endswith: '\wmic.exe'
    CommandLine|contains|all:
      - 'shadowcopy'
      - 'delete'
  selection_bcdedit:
    Image|endswith: '\bcdedit.exe'
    CommandLine|contains|all:
      - 'recoveryenabled'
      - 'no'
  filter_legitimate_backup:
    ParentImage|startswith:
      - 'C:\Program Files\Veeam\'
      - 'C:\Program Files\Commvault\'
  condition: 1 of selection_* and not filter_legitimate_backup
level: high
tags:
  - attack.impact
  - attack.t1490
```

---

## Containment & DFIR Triage Takeaways

- **Pivot on `ProcessGuid`, not just `ProcessId`:** Windows recycles PIDs quickly; Sysmon's `ProcessGuid` uniquely ties child commands and file writes back to the exact encryptor instance.
- **Alert on T1490 before encryption finishes:** Blocking or isolating a host on `vssadmin delete shadows` from a non-standard parent path stops mass encryption seconds into execution.
- **Test Sigma rules against benign admin baselines:** Document legitimate backup agent parent paths in `filter_*` blocks so SOC analysts never suffer alert fatigue.

Keep your endpoints monitored and **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
