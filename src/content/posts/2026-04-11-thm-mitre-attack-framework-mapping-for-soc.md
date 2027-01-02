---
title: "TryHackMe — MITRE ATT&CK: Mapping Detections & Closing Coverage Gaps"
description: "Aligning Sigma rules and telemetry sources against ATT&CK tactics and techniques — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-05-09"
slug: "thm-mitre-attack-framework-mapping-for-soc"
category: "Forensics"
series: "tryhackme"
seriesOrder: 26
difficulty: "Beginner"
tags: ["tryhackme", "forensics", "blue-team", "threat-hunting"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 4
---

Halloo — **SuiiKawaii** here! 👋✨ In TryHackMe's **MITRE ATT&CK** room, the real skill isn't memorizing T-codes—it's taking messy endpoint telemetry, mapping attacker behavior accurately to Tactics and Techniques, and proving which blind spots your SOC still needs to close. Let's walk through a practical SOC mapping workflow from raw logs to Sigma rules and coverage scoring!

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Why Naive "Alert Counting" Fails in a SOC

Many teams collect terabytes of Windows Security and Sysmon logs, turn on a vendor rule pack, and assume they are covered. During an incident or purple-team exercise, two failure modes show up immediately:

1. **Telemetry blind spots:** A detection rule references `CommandLine` or `ProcessAccess`, but PowerShell Script Block Logging (Event ID `4104`) or Sysmon Event ID `10` was never enabled on endpoints.
2. **Tactic clustering without depth:** Ninety percent of alerts sit in **Execution (`TA0002`)** while **Credential Access (`TA0006`)**, **Defense Evasion (`TA0005`)**, and **Lateral Movement (`TA0008`)** have zero verified detections.

MITRE ATT&CK fixes this by giving SOC analysts, threat hunters, and detection engineers one shared taxonomy: **Tactics** (the adversary's goal), **Techniques / Sub-techniques** (how the goal is achieved), and **Data Components** (the exact telemetry required to observe it).

---

## Step 1: Tracing Telemetry to ATT&CK Techniques

Suppose your SIEM ingests a normalized Windows Sysmon Event ID `1` (Process Creation) during a TryHackMe triage lab:

```json
{
  "EventID": 1,
  "UtcTime": "2026-05-08 14:22:11.402",
  "Host": "WKSTN-FIN04",
  "User": "CORP\\m.tanaka",
  "ParentImage": "C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE",
  "Image": "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
  "CommandLine": "powershell.exe -NoP -NonI -W Hidden -EncodedCommand SQBFAFgAIAAoAE4AZQB3AC0ATwBiAGoAZQBjAHQAIABOAGUAdAAuAFcAZQBiAEMAbABpAGUAbgB0ACkA",
  "Hashes": "SHA256=9F86D081884C7D659A2FEAA0C55AD015A3BF4F1B2B0B822CD15D6C15B0F00A08"
}
```

Breaking this single event down against ATT&CK reveals three distinct signals:

- **Parent-Child Anomaly (`WINWORD.EXE` $\rightarrow$ `powershell.exe`):** Indicates **Initial Access / User Execution (`TA0001` / `T1204.002`)** via a malicious document macro.
- **Hidden Encoded Interpreter (`-W Hidden -EncodedCommand`):** Maps directly to **Command and Scripting Interpreter: PowerShell (`T1059.001`)** combined with **Obfuscated Files or Information (`T1027`)**.
- **Required Data Components:** `Process: Process Creation` (Sysmon `EID 1` / Security `4688` with command-line auditing enabled) and `Script: Script Execution` (PowerShell `EID 4104`).

---

## Step 2: Encoding Mappings in Portable Sigma Rules

Instead of locking detections inside one proprietary SIEM query language, detection engineers write vendor-agnostic **Sigma** rules tagged with ATT&CK IDs so every alert automatically populates SOC coverage metrics:

```yaml
title: Encoded PowerShell Spawned by Office Application
id: 7f4a9c12-3e21-4d8a-9b60-112233445566
status: test
description: Detects Office processes spawning PowerShell with encoded or hidden execution flags.
references:
  - https://attack.mitre.org/techniques/T1059/001/
author: SuiiKawaii
date: 2026-05-09
tags:
  - attack.execution
  - attack.t1059.001
  - attack.defense_evasion
  - attack.t1027
logsource:
  category: process_creation
  product: windows
detection:
  selection_parent:
    ParentImage|endswith:
      - '\winword.exe'
      - '\excel.exe'
      - '\powerpnt.exe'
  selection_child:
    Image|endswith:
      - '\powershell.exe'
      - '\pwsh.exe'
    CommandLine|contains:
      - ' -enc '
      - ' -EncodedCommand '
      - ' -w hidden'
      - ' -WindowStyle Hidden'
  filter_legit_addin:
    CommandLine|contains: '\Program Files\ContosoAddin\sync.ps1'
  condition: selection_parent and selection_child and not filter_legit_addin
falsepositives:
  - Rare enterprise Office add-ins launching signed administrative scripts
level: high
```

Notice how `filter_legit_addin` documents known benign noise explicitly rather than silencing the whole rule.

---

## Step 3: Auditing Rule Coverage & Surfacing Blind Spots

To track which ATT&CK techniques actually have active Sigma rules—and which critical ones are missing—a SOC can run a lightweight Python inventory check across its detection repository:

```python
import pathlib
import re
import yaml

REQUIRED_BASELINE = {
    "T1059.001": "PowerShell Execution",
    "T1003.001": "LSASS Memory Dump",
    "T1053.005": "Scheduled Task Persistence",
    "T1021.002": "SMB/Windows Admin Shares",
    "T1566.001": "Spearphishing Attachment",
}

covered = {}
for path in pathlib.Path("./sigma_rules").rglob("*.yml"):
    rule = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    for tag in rule.get("tags", []):
        m = re.fullmatch(r"attack\.(t\d{4}(?:\.\d{3})?)", tag.lower())
        if m:
            tid = m.group(1).upper()
            covered.setdefault(tid, []).append(rule.get("title", path.name))

for tid, label in REQUIRED_BASELINE.items():
    rules = covered.get(tid, [])
    status = f"COVERED ({len(rules)} rule)" if rules else "GAP - NO RULE"
    print(f"{tid} | {label:<30} | {status}")
```

```text
T1059.001 | PowerShell Execution           | COVERED (1 rule)
T1003.001 | LSASS Memory Dump              | GAP - NO RULE
T1053.005 | Scheduled Task Persistence     | COVERED (2 rule)
T1021.002 | SMB/Windows Admin Shares       | GAP - NO RULE
T1566.001 | Spearphishing Attachment       | COVERED (1 rule)
```

Once gaps like `T1003.001` (LSASS access) appear, export the results into **ATT&CK Navigator** JSON layers using a 0–3 maturity score: `0` = missing telemetry, `1` = logs collected only, `2` = Sigma rule deployed, `3` = validated via Atomic Red Team emulation.

### SOC Engineering Checklist
- **Verify telemetry before writing rules:** Confirm `4688` command-line auditing, Sysmon (`EID 1, 3, 10, 11`), and PowerShell `4104` are actively arriving in the SIEM.
- **Map behavior, not static IOCs:** Prioritize parent-child relationships, API access masks, and script blocks over brittle file hashes.
- **Test every rule with purple-team emulation:** A rule that has never fired against a controlled Atomic Red Team test is an assumption, not a detection.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
