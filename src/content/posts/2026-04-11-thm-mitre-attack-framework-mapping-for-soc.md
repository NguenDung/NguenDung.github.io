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
readingTime: 6
---

A Sigma rule for encoded PowerShell can pass every syntax linter in CI and still sit completely silent during an Atomic Red Team exercise if Windows never emits the fields the rule expects. That exact disconnect is what the TryHackMe **MITRE ATT&CK** room trains you to spot: memorizing T-codes does nothing for a SOC unless you can trace raw endpoint telemetry down to specific ATT&CK Data Components, write portable detections around attacker behavior, and prove which blind spots remain open.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Why Naive "Alert Counting" Fails in a SOC

Collecting gigabytes of Windows Security and Sysmon logs and enabling a vendor rule pack creates a false sense of visibility. During an incident or purple-team validation, two structural failure modes show up almost immediately:

1. **Telemetry blind spots:** A detection rule filters on `CommandLine` or `GrantedAccess`, yet Windows Security `4688` command-line auditing (`ProcessCreationIncludeCmdLine_Enabled`) or Sysmon Event ID `10` (`ProcessAccess`) was never enabled via GPO on endpoints.
2. **Tactic clustering without depth:** Ninety percent of active alerts pile up inside **Execution (`TA0002`)** while **Credential Access (`TA0006`)**, **Defense Evasion (`TA0005`)**, and **Lateral Movement (`TA0008`)** have zero verified coverage.

MITRE ATT&CK resolves this by giving detection engineers, SOC analysts, and threat hunters one shared taxonomy: **Tactics** (the adversary's tactical objective), **Techniques and Sub-techniques** (the mechanism used), and **Data Sources / Data Components** (the exact telemetry channel required to observe that behavior).

```text
+--------------------+     +-----------------------+     +------------------------+
| Endpoint Telemetry | --> | Log Shipper & Schema  | --> | Sigma Rules + ATT&CK   |
| Sysmon 1,3,10      |     | Winlogbeat / OCSF-ECS |     | attack.t1059.001 tag   |
| Sec 4688, PS 4104  |     | Normalized fields     |     | Navigator Layer (0..3) |
+--------------------+     +-----------------------+     +------------------------+
```

---

## Tracing Raw Telemetry to ATT&CK Data Components

Suppose your SIEM ingests a normalized Windows Sysmon Event ID `1` (`Process Creation`) event during triage:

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

Dissecting this single event against ATT&CK exposes three distinct behavioral signals and the telemetry dependencies behind them:

- **Parent-child anomaly (`WINWORD.EXE` -> `powershell.exe`):** Indicates **User Execution: Malicious File (`T1204.002`)** following initial delivery (`TA0001`). Observing this reliably requires the `Process: Process Creation` data component (Sysmon `EID 1` or Windows Security `EID 4688` with command-line auditing enabled).
- **Hidden encoded interpreter (`-W Hidden -EncodedCommand`):** Maps to **Command and Scripting Interpreter: PowerShell (`T1059.001`)** paired with **Obfuscated Files or Information (`T1027`)**. Decoding the UTF-16LE Base64 payload reveals `IEX (New-Object Net.WebClient)`, which triggers `Script: Script Execution` via ETW provider `Microsoft-Windows-PowerShell` (Event ID `4104`) even if the command line was obfuscated further in memory.
- **Credential access blind-spot check (`T1003.001`):** Detecting LSASS memory dumps requires `Process: OS API Execution` or `Process: Process Access` (Sysmon `EID 10` targeting `\lsass.exe` with `GrantedAccess` bitmasks such as `0x1010`, `0x1410`, or `0x1FFFFF`). Without `EID 10` in your Sysmon XML config—and `CallTrace` exclusions for known-good EDR or AV hooks so the channel does not drown in volume—LSASS rules never fire.
- **Lateral movement correlation (`T1021.002`):** Spotting SMB admin-share movement depends on enabling `Audit File Share` (`EventID 5140` and `5145` for `ADMIN$`/`C$`) alongside service-creation events (`EventID 7045` or `4697`) on the destination host; looking only at source workstation logs misses the remote execution half completely.

---

## Subtle Evasion Cases and Rule Overfitting

Mapping a single lab event is only step one. In production, adversaries routinely exploit parser quirks that break brittle string matches:

- **PowerShell unambiguous prefix matching:** PowerShell accepts shortened parameter prefixes such as `-e`, `-en`, `-enc`, or `-ec` instead of `-EncodedCommand`, as well as `-w 1` or `-WindowStyle 1` instead of `Hidden`. Matching only `' -EncodedCommand '` misses trivial flag shortening.
- **Unmanaged PowerShell hosts:** Attackers loading `System.Management.Automation.dll` directly inside a custom .NET binary or `msbuild.exe` never spawn `powershell.exe` or `pwsh.exe`. Event ID `4104` (Script Block Logging) catches the decoded script block anyway, whereas process-creation rules miss it completely.
- **Parent PID spoofing:** Using `UpdateProcThreadAttribute` with `PROC_THREAD_ATTRIBUTE_PARENT_PROCESS` lets a loader spoof `ParentImage` as `explorer.exe` or `svchost.exe`. Correlating `Sysmon EID 1` with ETW Thread Intelligence (`EID 8` / kernel process creation callbacks) catches mismatched creator PIDs.

---

## Encoding Mappings in Portable Sigma Rules

To avoid locking detection logic into one vendor's query syntax, write portable **Sigma** rules with explicit ATT&CK tags and documented benign exclusions:

```yaml
title: Encoded PowerShell Spawned by Office Application
id: 7f4a9c12-3e21-4d8a-9b60-112233445566
status: test
description: Detects Office applications spawning PowerShell with hidden or encoded flags.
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
      - ' -enc'
      - ' -EncodedCommand'
      - ' -ec '
      - ' -w hidden'
      - ' -w 1'
      - ' -WindowStyle Hidden'
  filter_legit_addin:
    CommandLine|contains: '\Program Files\ContosoAddin\sync.ps1'
  condition: selection_parent and selection_child and not filter_legit_addin
falsepositives:
  - Signed enterprise Office add-ins launching maintenance scripts
level: high
```

Notice how `filter_legit_addin` documents expected administrative noise explicitly instead of weakening the core behavioral condition. Before shipping rules to production, verify log delivery and validate syntax with `pySigma` / `sigma-cli`:

```bash
# Check Windows Security 4688 auditing and compile Sigma rules for target SIEM
auditpol /get /category:"Detailed Tracking"
sigma check ./sigma_rules/
sigma convert -t splunk -p sysmon ./sigma_rules/office_encoded_ps.yml
```

---

## Auditing Rule Coverage and Closing Gaps

Once your rules carry standardized `attack.tXXXX` tags, you can audit your detection repository programmatically against a baseline threat profile and export maturity scores (`0` = missing telemetry, `1` = logs collected only, `2` = Sigma rule deployed, `3` = validated via Atomic Red Team emulation) into **ATT&CK Navigator**:

```python
import json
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

navigator_techniques = []
for tid, label in REQUIRED_BASELINE.items():
    rules = covered.get(tid, [])
    score = 2 if rules else 0
    status = f"COVERED ({len(rules)} rule)" if rules else "GAP - NO RULE"
    print(f"{tid} | {label:<30} | {status}")
    navigator_techniques.append({"techniqueID": tid, "score": score})

pathlib.Path("coverage_layer.json").write_text(
    json.dumps({"name": "SOC Baseline", "domain": "enterprise-attack", "techniques": navigator_techniques}, indent=2),
    encoding="utf-8",
)
```

```text
T1059.001 | PowerShell Execution           | COVERED (1 rule)
T1003.001 | LSASS Memory Dump              | GAP - NO RULE
T1053.005 | Scheduled Task Persistence     | COVERED (2 rule)
T1021.002 | SMB/Windows Admin Shares       | GAP - NO RULE
T1566.001 | Spearphishing Attachment       | COVERED (1 rule)
```

### Hardening and Detection Operations Checklist
- **Gate rules on live telemetry:** Confirm `4688` command-line auditing, Sysmon (`EID 1, 3, 10, 11`), and PowerShell `4104` actually land in the SIEM index before marking a technique covered.
- **Detect invariants, not brittle hashes:** Anchor Sigma logic on parent-child relationships, `GrantedAccess` masks, script blocks, and network sinks rather than single-use IOCs.
- **Run continuous purple-team regression:** Treat an untested Sigma rule as unverified code; execute controlled Atomic Red Team tests after every Sysmon or SIEM parser update to prove alerts still fire.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
