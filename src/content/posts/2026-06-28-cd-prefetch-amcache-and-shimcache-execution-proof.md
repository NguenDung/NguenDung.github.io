---
title: "CyberDefenders — Windows Execution Artifacts: Prefetch, Amcache & Shimcache"
description: "Proving binary execution and SHA-1 hashes even after attacker cleanup — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-07-20"
slug: "cd-prefetch-amcache-and-shimcache-execution-proof"
category: "Forensics"
series: "blueteam"
seriesOrder: 20
difficulty: "Intermediate"
tags: ["cyberdefenders", "forensics", "disk-memory", "windows-logs"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ Attackers love deleting their dropped binaries and clearing `Security.evtx` before logging off, hoping defenders can't prove what ran. Fortunately, Windows maintains multiple independent execution and compatibility caches that survive file deletion. In this walkthrough of **CyberDefenders — Windows Execution Artifacts: Prefetch, Amcache & Shimcache**, we'll triangulate these three artifacts—and avoid the classic timestamp trap that trips up even experienced analysts.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## 1. Execution Proof Matrix: Don't Conflate These Artifacts

Before touching a parser, lock in what each artifact actually proves on Windows 10/11:

| Artifact | Location | Proves Execution? | Timestamp Meaning | Stores File Hash? |
|---|---|---|---|---|
| **Prefetch** | `C:\Windows\Prefetch\*.pf` | **Yes** (strongest) | Last 8 run timestamps (UTC) | No (path hash in filename) |
| **Shimcache** | `SYSTEM\CurrentControlSet\Control\Session Manager\AppCompatCache` | **Not by itself** (OS compatibility check) | File `$STANDARD_INFORMATION` **LastModified** time | No |
| **Amcache** | `C:\Windows\AppCompat\Programs\Amcache.hve` | **Presence / linking** (often paired with execution) | Registry key last-write time | **Yes (SHA-1)** |

Never cite a Shimcache `LastModifiedTimeUTC` as an "execution timestamp" in an IR report! Shimcache records the PE's modification timestamp and on Windows 10/11 is typically flushed from kernel memory to the `SYSTEM` hive only during a clean shutdown or reboot.

---

## 2. Prefetch (`.pf`): Run Counts, Last 8 Runs & Loaded Files

When enabled (default on Windows workstations; disabled by default on Windows Server unless configured), Prefetch creates `C:\Windows\Prefetch\<EXENAME>-<8HEX>.pf` using MAM-compressed `SCCA` format. Even if the attacker deletes `C:\Users\Public\stager.exe`, its `.pf` file retains:
- **Executable path & 8-character path hash** (differentiating two binaries with the same name in different folders).
- **RunCount** and up to **8 previous execution timestamps**.
- **FilesLoaded / Directories**: every DLL, config file, or payload touched during the first ~10 seconds of startup.

Use `PECmd.exe` to parse an evidence directory cleanly:

```powershell
# Parse all .pf files into CSV and inspect a deleted stager's loaded handles
.\PECmd.exe -d "D:\Evidence\Windows\Prefetch" --csv "D:\Triage" --csvf prefetch.csv

Import-Csv "D:\Triage\prefetch.csv" | Where-Object { $_.ExecutableName -match 'STAGER|RUNDLL32|POWERSHELL' } |
    Select-Object ExecutableName, RunCount, LastRun, PreviousRun0, FilesLoaded | Format-List
```

```text
ExecutableName : STAGER.EXE
RunCount       : 3
LastRun        : 2026-06-21 16:42:08
PreviousRun0   : 2026-06-21 16:39:51
FilesLoaded    : \VOLUME{01da9c...}\WINDOWS\SYSTEM32\NTDLL.DLL, \VOLUME{01da9c...}\USERS\PUBLIC\STAGE2.DAT
```

Notice `STAGE2.DAT` in `FilesLoaded`—Prefetch just handed you the secondary payload path even if `stager.exe` and `stage2.dat` were both wiped.

---

## 3. Recovering SHA-1 Hashes from `Amcache.hve` & Parsing Shimcache

When an executable is deleted before you can hash it on disk, **`Amcache.hve`** (`Root\InventoryApplicationFile` on Windows 10/11) is your recovery lifeline. Each subkey stores `LowerCaseLongPath`, `Publisher`, `Version`, and `FileId`—where `FileId` is `"0000"` followed by the binary's **40-character SHA-1 hash**.

```powershell
# Parse Shimcache (SYSTEM hive) and Amcache.hve into timeline-ready CSVs
.\AppCompatCacheParser.exe -f "D:\Evidence\Windows\System32\config\SYSTEM" --csv "D:\Triage" --csvf shimcache.csv
.\AmcacheParser.exe -f "D:\Evidence\Windows\AppCompat\Programs\Amcache.hve" --csv "D:\Triage" --csvf amcache.csv
```

If you are working on a Linux DFIR workstation without Windows binaries, you can extract SHA-1 hashes directly from `Amcache.hve` using `python-registry`:

```python
from Registry import Registry

reg = Registry.Registry("Amcache.hve")
root = reg.open("Root\\InventoryApplicationFile")

for subkey in root.subkeys():
    vals = {v.name(): v.value() for v in subkey.values()}
    path = vals.get("LowerCaseLongPath", "")
    file_id = vals.get("FileId", "")
    sha1 = file_id[4:] if isinstance(file_id, str) and file_id.startswith("0000") else file_id
    if "\\users\\public\\" in path.lower() or "\\programdata\\" in path.lower():
        print(f"KeyWrite={subkey.timestamp()}Z | SHA1={sha1} | Path={path}")
```

Correlating the `LowerCaseLongPath` from `Amcache.hve` with a matching `.pf` run timestamp and an entry in `shimcache.csv` gives ironclad proof: *this exact binary path, matching this SHA-1 hash, executed on the host at this UTC time*.

---

## 4. Triaging & Collection Checklist

- **Collect before rebooting:** Because Shimcache lives in kernel memory until shutdown and volatile `BAM`/`DAM` (`HKLM\SYSTEM\CurrentControlSet\Services\bam\State\UserSettings`) tracks recent executions live, acquire hives and `Prefetch` with KAPE or a raw NTFS collector before powering down.
- **Check Windows Server Prefetch state:** If `EnablePrefetcher` is `0` on a server, lean on `Amcache.hve`, `BAM`, `SRUM` (`SRUDB.dat`), and Sysmon Event ID 1 (`ProcessCreate`) instead.
- **Watch for `vssadmin` / `Prefetch` wiping:** Sudden gaps in `C:\Windows\Prefetch` timestamps paired with `fsutil usn deletejournal` are high-signal anti-forensics indicators—check Volume Shadow Copies (`vssadmin list shadows`) immediately.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
