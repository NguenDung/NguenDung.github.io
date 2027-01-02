---
title: "Crackmes RE — Automating Ghidra Headless Scripts for Large Binary Sets"
description: "Running analyzeHeadless with Python/Java scripts to export call graphs & IOCs — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-09-10"
slug: "crackmes-ghidra-headless-batch-analysis"
category: "Reverse Engineering"
series: "crackmes"
seriesOrder: 10
difficulty: "Advanced"
tags: ["crackmes", "reverse-engineering", "ghidra", "automation"]
officialUrl: "https://crackmes.one/"
featured: false
comments: true
readingTime: 4
---

Konmachi — **SuiiKawaii** here! 👋✨ Opening Ghidra's CodeBrowser works nicely for a single crackme, yet once you face a corpus of 50 binaries—or an incident-response triage directory full of stripped ELF and PE artifacts—manual clicking collapses immediately. Ghidra's `analyzeHeadless` runner solves this by turning project import, selective auto-analysis, and structured feature extraction into a repeatable command-line pipeline.

![Suisei Intro](/assets/images/homelab/Suiw.gif)

---

## 1. Designing a Fast, Isolated `analyzeHeadless` Pipeline

By default, Ghidra runs every analyzer it owns, including `Decompiler Parameter ID`, which can stall a batch job for minutes on a single C++ binary. Splitting configuration into a `-preScript` (tuning analyzers before auto-analysis starts) and a `-postScript` (extracting call graphs, imported APIs, and cross-referenced strings) keeps throughput predictable.

Always run batch analysis inside a disposable project directory or `-deleteProject` scratch folder, enforce per-sample timeouts, and never execute untrusted samples during static extraction.

```bash
#!/usr/bin/env bash
set -euo pipefail

GHIDRA_HEADLESS="${GHIDRA_HOME}/support/analyzeHeadless"
PROJ_DIR="/tmp/ghidra_batch_proj"
OUT_DIR="./triage_json"
SCRIPT_DIR="./ghidra_scripts"

mkdir -p "$PROJ_DIR" "$OUT_DIR"

find ./samples -maxdepth 1 -type f | xargs -P 4 -I {} bash -c '
  bin="{}"
  name="$(basename "$bin")"
  timeout 180s "'"$GHIDRA_HEADLESS"'" "'"$PROJ_DIR"'" "job_${name}_$$" \
    -import "$bin" \
    -preScript tune_analyzers.py \
    -postScript export_triage.py "'"$OUT_DIR"'" \
    -deleteProject \
    -analysisTimeoutPerFile 120 \
    > "'"$OUT_DIR"'/${name}.log" 2>&1 || echo "[WARN] timed out or failed: $name"
'
```

Notice `-deleteProject` paired with unique per-worker project names (`job_${name}_$$`): parallel `xargs -P 4` workers cannot share a single Ghidra project lock file without colliding.

---

## 2. Tuning Analyzers via `-preScript`

Before Ghidra disassembles or decompiles, a lightweight Jython pre-script can disable heavyweight passes that aren't needed for initial call-graph and IOC triage:

```python
# tune_analyzers.py (Ghidra Jython -preScript)
# Disable expensive parameter-ID and aggressive speculation during batch triage
from ghidra.app.script import GhidraScript

OPTS = {
    "Decompiler Parameter ID": "false",
    "Aggressive Instruction Finder": "false",
    "Stack": "true",
    "Reference": "true",
}

opts = currentProgram.getOptions(currentProgram.ANALYSIS_PROPERTIES)
for key, val in OPTS.items():
    if opts.contains(key):
        opts.setBoolean(key, val == "true")
println("[preScript] Tuned analysis options for {}".format(currentProgram.getName()))
```

Disabling `Decompiler Parameter ID` alone frequently cuts per-binary CPU time by 40–60% on medium-sized C++ crackmes while preserving function boundaries, imported thunks, and string cross-references.

---

## 3. Exporting Call Graphs, Sink APIs & String Xrefs

Inside the `-postScript`, query Ghidra's `FunctionManager`, `ReferenceManager`, and `DefinedDataIterator` directly. Writing one JSON file per binary keyed by SHA-256 makes downstream ranking trivial.

```python
# export_triage.py (Ghidra Jython -postScript)
import json
import os
from ghidra.program.util import DefinedDataIterator

WATCH_IMPORTS = {
    "ptrace", "mprotect", "VirtualProtect", "EVP_DecryptInit_ex",
    "strcmp", "memcmp", "dlopen", "system", "execve",
}

out_dir = getScriptArgs()[0]
fm = currentProgram.getFunctionManager()
rm = currentProgram.getReferenceManager()

functions = list(fm.getFunctions(True))
imports_hit = []
call_edges = []

for fn in functions:
    name = fn.getName()
    if fn.isExternal() or fn.isThunk():
        if any(tok in name for tok in WATCH_IMPORTS):
            callers = [str(ref.getFromAddress()) for ref in rm.getReferencesTo(fn.getEntryPoint())]
            imports_hit.append({"symbol": name, "caller_count": len(callers), "callers": callers[:10]})
        continue

    callees = [c.getName() for c in fn.getCalledFunctions(monitor)]
    if callees:
        call_edges.append({"caller": name, "entry": str(fn.getEntryPoint()), "callees": callees[:25]})

strings_with_xrefs = []
for data in DefinedDataIterator.definedStrings(currentProgram):
    val = str(data.getValue())
    if len(val) >= 6:
        xrefs = rm.getReferenceCountTo(data.getAddress())
        if xrefs > 0:
            strings_with_xrefs.append({"addr": str(data.getAddress()), "xrefs": xrefs, "text": val[:120]})

report = {
    "program": currentProgram.getName(),
    "sha256": currentProgram.getExecutableSHA256(),
    "arch": str(currentProgram.getLanguageID()),
    "function_count": len(functions),
    "watched_imports": imports_hit,
    "call_edges": call_edges[:200],
    "strings": strings_with_xrefs[:150],
}

out_path = os.path.join(out_dir, "{}.json".format(report["sha256"] or currentProgram.getName()))
with open(out_path, "w") as fh:
    json.dump(report, fh, indent=2)
println("[postScript] Wrote {}".format(out_path))
```

A single run produces clean, diffable JSON you can immediately query with `jq` (or aggregate across a corpus in Python to rank binaries by anti-debug calls and crypto imports):

```bash
$ jq '{program, function_count, watched_imports}' ./triage_json/*.json
{
  "program": "gatekeeper_stripped.elf",
  "function_count": 148,
  "watched_imports": [
    {
      "symbol": "ptrace",
      "caller_count": 1,
      "callers": ["00101428"]
    },
    {
      "symbol": "EVP_DecryptInit_ex",
      "caller_count": 2,
      "callers": ["001016b0", "00101804"]
    }
  ]
}
```

---

## 4. Operational Guardrails for Batch Reverse Engineering

Headless automation eliminates repetitive GUI setup, provided you keep safety and determinism tight:

- **Quarantine the execution environment:** Run `analyzeHeadless` inside a read-only, network-disabled container (`--network=none`) with bounded JVM heap (`MAXMEM=4G`) so malformed ELF/PE headers cannot exhaust host RAM.
- **Pin Ghidra and script versions:** Log the Ghidra version and script commit hash inside each JSON report so longitudinal comparisons across sample sets stay reproducible.
- **Handle analyzer timeouts explicitly:** Always pass `-analysisTimeoutPerFile` and a wrapper `timeout` so pathological obfuscated control-flow graphs fail gracefully instead of wedging CI workers.
- **Feed findings into targeted deep dives:** Use the JSON summary to prioritize which 2 or 3 binaries actually merit interactive decompiler review or narrow YARA signature authoring.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
