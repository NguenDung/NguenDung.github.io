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
readingTime: 7
---

Edit a SIEM correlation rule directly inside a web UI on a Friday afternoon, drop one parenthesis in an exclusion clause, and you can silently mute credential-dumping alerts for three weeks. Push an untested YARA rule with a two-byte wildcard string, and endpoint scanners spike CPU across every build agent in the fleet.

Treating detections like disposable search queries guarantees silent regressions and analyst burnout. A resilient **Detection-as-Code** workflow puts **Sigma** (for normalized behavioral log analytics) and **YARA** (for binary and memory triage) through the same version control, schema linting, synthetic replay tests, and precision telemetry as production application code.

![Suisei Intro](/assets/images/markdown/suii.gif)

---

## Detection-as-Code Architecture & Behavioral Invariants

Atomic indicators—SHA-256 hashes, single C2 IPs, or raw domain strings—decay within hours because recompiling a binary or rotating an edge proxy takes seconds. Durable rules sit near the top of the Pyramid of Pain, matching **behavioral invariants** attackers struggle to eliminate without breaking their own tooling:

- **Process ancestry & privilege transitions:** A database service or web worker spawning an interactive shell (`xp_cmdshell`, `sqlcmd`, or `curl`) rather than running normal client queries.
- **Structural binary traits:** Non-standard PE section entropy paired with virtual memory allocation/protection Win32 APIs and missing authenticode metadata.
- **Pipeline-compiled schemas:** Authoring rules once in **Sigma** so `pySigma` backend pipelines translate generic fields (`ParentImage`, `CommandLine`) cleanly into Splunk SPL, Sentinel KQL, or Elastic EQL without duplicating logic across SIEMs.

```text
  Git PR (Sigma + YARA + JSON Fixtures)
         │
         ├──▶ sigma check + convert (pySigma Sysmon/Windows pipelines)
         ├──▶ yarac -w (atom quality + regex/unreferenced string lint)
         └──▶ pytest TP/FP replay (must match attack event, ignore benign admin event)
                   │
                   ▼
         Deploy as status: test ──▶ 14-day ticket precision >= 70% ──▶ Promote to stable
```

---

## Sigma Mechanics: Ancestry, Field Mapping & Silent Failures

Robust Sigma rules anchor on **unexpected parent-child execution trees** rather than brittle full-path or filename matches. Filtering on database server parents (`sqlservr.exe`, `mysqld.exe`, `postgres.exe`) spawning shells or living-off-the-land utilities catches SQL-injection-to-RCE chains regardless of which temporary directory the payload lands in:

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

### Real-World Sigma Pitfalls
- **Missing telemetry fields fail closed:** Windows Security `EventID 4688` only populates `CommandLine` and `ParentProcessName` when specific Group Policy audit sub-categories are enabled; otherwise `filter_known_backup` or `selection_parent` compiles to a query that never matches. Always verify your `pySigma` pipeline maps `ParentImage` to the exact field actually ingested in production (such as Sysmon `EventID 1`), and inspect the generated SPL/KQL output whenever a pipeline changes.
- **Modifier semantics and case sensitivity:** Sigma's `|endswith` and `|contains` modifiers are case-insensitive on most SIEM backends, while `|re` regexes may inherit case sensitivity from the target engine. When matching flags like `-enc` or `/c`, prefer `|windash` (so `-` and `/` variants both match) instead of duplicating patterns manually.
- **Over-broad exclusion filters:** Writing `not filter_known_backup` with `CommandLine|contains: 'db_snapshot'` allows an attacker to bypass the rule simply by appending `--db_snapshot` to a malicious payload. Anchor exclusions on full signed paths or specific `ParentCommandLine` + `User` pairs.
- **PID reuse in long time windows:** When correlating process creation across minutes, join on `ProcessGuid` / `ParentProcessGuid` (Sysmon) rather than numeric PIDs, which Windows aggressively recycles. Pair `EventID 1` process trees with Sysmon `EventID 3` (network connections) or `EventID 7` (unsigned DLL loads) when hunting in-memory database implants that never spawn `cmd.exe`.

---

## YARA Under the Hood: Atoms, Entropy & PE Constraints

Underneath its readable syntax, YARA compiles strings into an **Aho-Corasick state machine** indexed by short 4-byte **atoms**. If a string starts with repeated `0x00` padding, wildcards (`??`), or fewer than 4 distinct bytes, the engine falls back to weak atoms, triggering massive candidate-offset verification and spiking endpoint scan latency.

Compiling with `yarac -w` catches weak atoms, unreferenced strings, and slow regex backtracking before deployment. Pairing `pe` module checks (`pe.is_64bit()`, `pe.sections`) with `math.entropy()` prevents scanning non-PE files and isolates genuinely anomalous payloads:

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

Notice the deliberate design choices here: legitimate installers routinely pack icons, manifests, and compressed archives inside `.rsrc` with entropy above `7.2`, so excluding `.rsrc` avoids false positives on commercial software. Checking `pe.imports("KERNEL32.dll", "VirtualAlloc")` (exact IAT import parsing) is even stricter than scanning raw ASCII strings when binaries are unpacked, though keeping `$api_*` strings lets the rule still catch custom dynamic-import stubs that embed API names for `GetProcAddress` resolution.

Similarly, placing `uint16(0) == 0x5A4D` first short-circuits the `pe` parser immediately on non-MZ files. Just remember that YARA evaluates `strings:` across the buffer *before* running the `condition:` expression—so keeping your string atoms specific (`VirtualProtect`, `CreateThread` rather than two-byte opcodes) is what actually protects endpoint scan speed, and decomposing shared header logic into `private rule is_win64_pe` keeps larger rulebases modular without emitting duplicate alerts.

Verify rules locally before opening a pull request:

```bash
# Treat YARA performance/atom warnings as hard errors and test against a sample directory
yarac -w rules/yara/stager_entropy.yar build/stager.yac
yara -s -m build/stager.yac tests/samples/
```

---

## CI Validation & Synthetic Replay Testing

Never merge a rule without testing it against **both** a positive attack fixture and a negative administrative log event. Each Sigma rule should ship with paired Sysmon `EventID 1` JSON fixtures (`tests/fixtures/<rule_id>.json`):

```json
{
  "true_positives": [
    {
      "EventID": 1,
      "ParentImage": "C:\\Program Files\\Microsoft SQL Server\\MSSQL16\\MSSQL\\Binn\\sqlservr.exe",
      "Image": "C:\\Windows\\System32\\cmd.exe",
      "CommandLine": "cmd.exe /c powershell -enc SQBFAFgA..."
    }
  ],
  "true_negatives": [
    {
      "EventID": 1,
      "ParentImage": "C:\\Program Files\\Microsoft SQL Server\\MSSQL16\\MSSQL\\Binn\\sqlservr.exe",
      "Image": "C:\\Windows\\System32\\cmd.exe",
      "CommandLine": "cmd.exe /c C:\\Program Files\\AcmeBackup\\db_snapshot.cmd"
    }
  ]
}
```

Wire `sigma-cli`, `yarac`, and `pytest` into CI so syntax breaks, backend pipeline mismatches, or accidental exclusion regressions fail the PR automatically. In `test_detection_fixtures.py`, parse each rule's `detection:` blocks or execute the compiled query against an ephemeral local DuckDB/SQLite/Logscale test runner so every `true_positives` row fires and every `true_negatives` row stays silent:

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

---

## Production Fidelity Telemetry & Rule Lifecycle

Deploying a rule is step one; keeping alert precision high requires closing the feedback loop with closed SOC triage tickets. Track **benign true positives (BTP)** separately from genuine **false positives (FP)**: when `sqlservr.exe` really *did* spawn `cmd.exe` for an undocumented maintenance job, the rule worked—it just needs a tight, ticket-backed exclusion rather than deletion.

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

- **Enforce staged promotion:** Run every new rule in `status: test` (routing to a low-urgency triage queue or Slack channel) for 14 days before promoting to `stable` pager alerting, and validate unique rule `id` UUIDs plus YARA rule names across the entire repository so merges never collide in a unified `.yac` bundle.
- **Require linked triage runbooks:** Block rule PRs that lack a concise analyst runbook listing expected scope, containment commands, and known legitimate software triggers.
- **Auto-quarantine noisy rules:** Demote any rule whose 14-day precision drops below `0.70` (or whose daily volume spikes unexpectedly after an OS/agent patch) back to tuning mode so analysts never develop alert blindness.

---

## Thanks for reading!

Until next time — **Otsumachi!! 💙☄️✨**

![Wah](/assets/images/aboutme/imin.gif)
