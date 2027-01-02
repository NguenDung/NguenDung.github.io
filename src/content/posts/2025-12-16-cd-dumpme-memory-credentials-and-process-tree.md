---
title: "CyberDefenders — DumpMe: Correlating Parent-Child Processes in Memory"
description: "Detecting anomalous svchost/cmd ancestry and dumping suspicious process images — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-01-29"
slug: "cd-dumpme-memory-credentials-and-process-tree"
category: "Forensics"
series: "blueteam"
seriesOrder: 12
difficulty: "Intermediate"
tags: ["cyberdefenders", "forensics", "volatility", "disk-memory"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ Knowing what a *healthy* Windows process tree looks like in RAM is half the battle in memory forensics. In **CyberDefenders — DumpMe**, the real signal hides in subtle parent-child ancestry violations, suspicious handles into `lsass.exe`, and binaries masquerading under system names—all recoverable directly from volatile memory with **Volatility 3**.

![Suisei Intro](/assets/images/aboutme/suisei.gif)

---

## Baseline Windows Ancestry in Memory

Before flagging anomalies, anchor on the invariants of a standard Windows boot hierarchy:
- **`System` (PID 4)** spawns **`smss.exe`** (Session Manager).
- **`smss.exe`** spawns **`csrss.exe`** and **`wininit.exe`** in Session 0, then exits its child session launchers after starting Session 1's **`csrss.exe`** and **`winlogon.exe`**.
- **`wininit.exe`** spawns **`services.exe`**, **`lsass.exe`**, and (when VBS/Credential Guard is active) **`lsaiso.exe`**.
- **`services.exe`** is the **only** legitimate parent of **`svchost.exe`**, **`spoolsv.exe`**, and **`taskhostw.exe`**.
- **`winlogon.exe`** launches **`userinit.exe`**, which spawns **`explorer.exe`** and exits—meaning `explorer.exe` normally appears with an exited parent PID.

Any `svchost.exe` whose `PPID` is not `services.exe`, any `lsass.exe` not spawned by `wininit.exe`, or an `explorer.exe` spawning a fresh `svchost.exe` is an immediate masquerading or injection red flag.

---

## Mapping Ancestry and Command Lines (`pstree`, `cmdline`)

Begin by dumping the process tree and command-line arguments from the RAM image to catch path spoofing (e.g., `C:\Users\Public\svchost.exe`) or missing `-k <ServiceGroup>` flags on `svchost.exe`:

```bash
$ vol -f DumpMe.raw windows.pstree
PID   PPID  ImageFileName   CreateTime
604   496   services.exe    2026-01-28 11:10:04.000000 UTC
* 812 604   svchost.exe     2026-01-28 11:10:05.000000 UTC
3120  2904  explorer.exe    2026-01-28 11:12:19.000000 UTC
* 2748 3120 cmd.exe         2026-01-28 11:19:40.000000 UTC
** 3912 2748 svchost.exe    2026-01-28 11:20:02.000000 UTC

$ vol -f DumpMe.raw windows.cmdline --pid 2748 3912
PID   Process       Args
2748  cmd.exe       "C:\Windows\System32\cmd.exe" /c start C:\ProgramData\svchost.exe
3912  svchost.exe   C:\ProgramData\svchost.exe -d
```

Here `PID 3912` calls itself `svchost.exe`, yet its parent is `cmd.exe` (`PID 2748`) and its binary lives in `C:\ProgramData\svchost.exe` without a `-k` service group argument.

---

## Hunting Credential Access & Privilege Escalation

When an incident involves credential theft, check both **token privileges** (`windows.getsids` / `windows.privileges`) and **open process handles** targeting `lsass.exe` (`PID 632` in the example below). Even if a credential dumper deleted its `.dmp` output from disk, open handles, `malfind` regions, or residual memory artifacts still surface:

```bash
$ vol -f DumpMe.raw windows.privileges --pid 3912 | grep -i "SeDebugPrivilege"
PID   Process      Value  Privilege          Attributes
3912  svchost.exe  20     SeDebugPrivilege   Present,Enabled

$ vol -f DumpMe.raw windows.handles --pid 3912 | grep -i "lsass"
PID   Process      HandleValue  Type     GrantedAccess  Name
3912  svchost.exe  0x2b4        Process  0x1fffff       lsass.exe(632)
```

Seeing `SeDebugPrivilege` enabled on a rogue `C:\ProgramData\svchost.exe` alongside a `PROCESS_ALL_ACCESS` (`0x1fffff`) handle to `lsass.exe` is high-confidence evidence of credential harvesting in memory.

---

## Dumping the Process Image & Automating Baseline Checks

Extract the suspicious process executable cleanly with `windows.pslist --dump` (or `windows.memmap --dump` if the PE header on disk/pagefile is partially paged out) so you can hash it and inspect embedded strings:

```bash
mkdir -p ./dumped_3912
vol -f DumpMe.raw -o ./dumped_3912 windows.pslist --pid 3912 --dump
sha256sum ./dumped_3912/*.dmp
strings -el ./dumped_3912/*.dmp | grep -iE "http|lsass|minidump|token" | head -n 15
```

For larger triage workloads, I keep a small Python helper that parses Volatility 3 JSON output (`-r json`) from `windows.pslist` and flags Windows system binary ancestry or path violations automatically:

```python
import json
import subprocess

proc = subprocess.run(
    ["vol", "-q", "-r", "json", "-f", "DumpMe.raw", "windows.pslist"],
    capture_output=True, text=True, check=True,
)
rows = json.loads(proc.stdout)
by_pid = {r["PID"]: r["ImageFileName"].lower() for r in rows}

expected_parents = {
    "services.exe": {"wininit.exe"},
    "lsass.exe": {"wininit.exe"},
    "svchost.exe": {"services.exe"},
    "smss.exe": {"system"},
}

for r in rows:
    name = r["ImageFileName"].lower()
    parent_name = by_pid.get(r["PPID"], "<exited>")
    if name in expected_parents and parent_name not in expected_parents[name]:
        print(f"[ANOMALY] PID={r['PID']} {name} spawned by PPID={r['PPID']} ({parent_name})")
```

---

## Hardening Endpoint Ancestry & LSASS Protection

- **Enable Credential Guard & RunAsPPL:** Configure `LsaCfgFlags` and `RunAsPPL` (`ProtectedProcessLight`) so unsigned or non-protected processes cannot open `PROCESS_VM_READ` handles to `lsass.exe`.
- **Alert on Sysmon Event 10 (`GrantedAccess`) + Process Masquerading:** Detect any non-System32 binary named `svchost.exe`, `lsass.exe`, or `csrss.exe`, and monitor `0x1010`/`0x1410`/`0x1fffff` access masks against `lsass.exe`.
- **Correlate `timeliner` with Disk Artifacts:** Pair Volatility's `windows.timeliner` with `$MFT` / Amcache timestamps to bound the exact intrusion window.

---

## Thanks for reading!

Keep those process trees clean — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)
