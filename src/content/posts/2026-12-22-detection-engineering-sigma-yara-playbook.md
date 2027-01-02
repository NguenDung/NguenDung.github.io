---
title: "Detection Engineering Playbook: Building Resilient Sigma & YARA Pipelines"
description: "How modern Blue Teams design, test, version-control, and measure high-signal behavioral detections using Sigma, YARA, MITRE ATT&CK, and automated CI validation."
pubDate: "2026-11-10"
slug: "detection-engineering-sigma-yara-playbook"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "blue-team", "sigma", "yara", "threat-hunting", "sql-injection", "sysmon"]
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Writing a detection rule directly inside a SIEM web UI without version control, peer review, or test fixtures is how teams end up drowning in silent regressions and alert fatigue. In this playbook, we build a resilient **Detection-as-Code** workflow combining **Sigma** for behavioral log analytics and **YARA** for binary/artifact triage, backed by automated CI validation.

![Suisei Intro](/assets/images/markdown/suii.gif)

---

## Detection-as-Code Architecture & Pyramid of Pain

Static file hashes and single IP indicators expire in hours because recompiling a payload or rotating a proxy costs attackers seconds. High-durability detections target **behavioral invariants** near the top of the Pyramid of Pain:

- **Process ancestry & privilege transitions** (e.g., a database engine or web worker spawning an interactive shell via `xp_cmdshell` or `sqlcmd`).
- **Structural binary traits** (e.g., suspicious PE section entropy paired with specific Win32 API import combinations).
- **Schema-normalized log pipelines** using **Sigma** so one Git-reviewed YAML rule compiles cleanly to Splunk SPL, Microsoft Sentinel KQL, or Elastic EQL without vendor lock-in.

Treat every rule like production software: PR review, mandatory MITRE ATT&CK tagging, synthetic true-positive/false-positive unit tests, and automated CI gating before deployment.

---

## Authoring High-Signal Behavioral Sigma Rules

Good Sigma rules avoid brittle exact-path strings and instead match **parent-child execution anomalies**. Notice how filtering on parent image (`sqlservr.exe`, `postgres.exe`, `mysqld.exe`) plus unexpected child shells catches both SQL-injection-to-RCE chains and post-exploitation misuse without alerting on normal DBA maintenance scripts run from interactive terminals.

```yaml
title: Database Engine Spawning Interactive Shell or Recon Utility
id: 7c3a8d12-4b5e-4e9f-9a21-2026sigma01
status: test
description: Detects database server processes spawning shells or network utilities, indicative of SQL injection command execution (e.g., xp_cmdshell) or server-side RCE.
references:
  - https://attack.mitre.org/techniques/T1190/
author: SuiiKawaii
date: 2026-11-10
logsource:
  category: process_creation
  product: windows
detection:
  selection_parent:
    ParentImage|endswith:
      - '\sqlservr.exe'
      - '\mysqld.exe'
      - '\postgres.exe'
  selection_child:
    Image|endswith:
      - '\cmd.exe'
      - '\powershell.exe'
      - '\pwsh.exe'
      - '\certutil.exe'
      - '\curl.exe'
  filter_known_backup:
    CommandLine|contains: 'C:\Program Files\AcmeBackup\db_snapshot.cmd'
  condition: selection_parent and selection_child and not filter_known_backup
falsepositives:
  - Authorized scheduled database backup scripts invoked via database agent jobs
level: high
tags:
  - attack.initial_access
  - attack.t1190
  - attack.execution
  - attack.t1059
```

---

## Writing Structural YARA Rules That Survive Minor Rebuilds

Brittle YARA rules fail when an author strips debug symbols or flips a single C2 domain. Resilient YARA rules combine **file-format headers (`pe` module)**, **section constraints**, and **multiple independent behavioral indicators** (API imports + encoded staging markers):

```yara
import "pe"
import "math"

rule SUSPICIOUS_Stager_HighEntropy_Section_Win64 {
    meta:
        author = "SuiiKawaii"
        description = "Detects 64-bit PE payloads combining memory-allocation APIs with a high-entropy non-standard section"
        severity = "high"
        mitre_attck = "T1027"
    strings:
        $api_alloc = "VirtualAlloc" ascii
        $api_prot  = "VirtualProtect" ascii
        $api_thrd  = "CreateThread" ascii
        $ua_hint   = "Mozilla/5.0" ascii
    condition:
        uint16(0) == 0x5A4D and
        pe.is_64bit() and
        pe.number_of_sections >= 4 and
        all of ($api_*) and $ua_hint and
        for any sec in pe.sections : (
            sec.raw_data_size > 4096 and
            math.entropy(sec.raw_data_offset, sec.raw_data_size) >= 7.1 and
            not (sec.name == ".rsrc")
        )
}
```

Compiling rules with `yarac -w` catches slow regexes, unreferenced strings, and syntax mistakes before they ever hit an endpoint EDR scanner.

---

## Automated CI Validation & Synthetic Log Testing

Never merge a rule that hasn't been tested against **both** positive attack telemetry and benign administrative logs. Using `sigma-cli` (`pySigma`) and `yarac`, your CI pipeline can validate syntax, compile SIEM queries, and run deterministic replay tests in seconds:

```yaml
# .github/workflows/detection-ci.yml
name: Detection Pipeline CI
on: [pull_request]
jobs:
  validate-detections:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@b4ffde65f46336ab88eb53be808477a3936bae11
      - name: Validate Sigma syntax & compile target Splunk Sysmon queries
        run: |
          pip install sigma-cli pysigma-backend-splunk pysigma-pipeline-sysmon
          sigma check rules/sigma/
          sigma convert -t splunk -p sysmon -f default rules/sigma/ -o build/splunk_queries.txt
      - name: Compile YARA rules with warnings as errors
        run: |
          yarac -w rules/yara/*.yar build/compiled.yac
      - name: Run synthetic TP/FP detection unit tests
        run: |
          pytest tests/test_detection_fixtures.py -v
```

Each rule directory should carry a paired fixture file (`tests/fixtures/<rule_id>.json`) containing at least one Sysmon `EventID 1` JSON event that **must** trigger and one benign DBA/admin event that **must not** trigger.

---

## Fidelity Telemetry & Operational Checklist

Once rules deploy, measure **rule health** continuously so noisy detections are tuned or retired rather than ignored by analysts:

```python
# Compute per-rule precision and alert volume from closed SOC triage tickets
def summarize_rule_health(tickets: list[dict]) -> dict[str, dict]:
    stats: dict[str, dict] = {}
    for t in tickets:
        bucket = stats.setdefault(t["rule_id"], {"tp": 0, "fp": 0, "benign_tp": 0})
        bucket[t["verdict"]] += 1
    for rule_id, counts in stats.items():
        total = sum(counts.values())
        counts["precision"] = round((counts["tp"] + counts["benign_tp"]) / total, 3) if total else 0.0
    return stats
```

- **Target behavioral invariants:** Prefer parent-child process trees and structural PE checks over raw hashes or static IPs.
- **Mandate triage runbooks:** Every PR adding a Sigma/YARA rule must link a short analyst playbook (scope, containment, known FPs).
- **Quarantine noisy rules automatically:** Any rule dropping below 70% precision over 14 days moves from `production` back to `test` tuning mode.

---

## Thanks for reading!

Until next time — **Otsumachi!! 💙☄️✨**

![Wah](/assets/images/aboutme/imin.gif)
