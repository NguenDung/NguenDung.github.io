---
title: "CyberDefenders — Reveal: Hunting Suspicious DLL Loads in Volatility 3"
description: "Using windows.pslist, dlllist, and netscan in Volatility 3 to triage RAM dumps — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-01-25"
slug: "cd-reveal-volatility3-dll-injection-triage"
category: "Forensics"
series: "blueteam"
seriesOrder: 11
difficulty: "Beginner"
tags: ["cyberdefenders", "forensics", "volatility", "blue-team"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ Memory forensics is where fileless loaders and sideloaded DLLs run out of places to hide. Today we're tackling **CyberDefenders — Reveal**, walking through how **Volatility 3** correlates running processes, active network sockets, PEB module lists, and unbacked executable memory regions to pinpoint a suspicious DLL load in RAM.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Challenge Context & Evidence Integrity

In a classic endpoint triage scenario like *Reveal*, you are handed a raw Windows memory dump acquired after suspicious network or host alerts. Unlike Volatility 2—where analysts had to guess `--profile=Win10x64_...`—Volatility 3 automatically resolves kernel symbols via Windows PDBs (`Kernel` / `ISF` tables).

Before running plugins, always hash the memory image read-only so your triage results remain verifiable and repeatable:

```bash
$ sha256sum -b 192-Reveal.dmp
4c8a91d3f12b7e66a0b48802965e1f7192837465abcd... *192-Reveal.dmp

$ vol -f 192-Reveal.dmp windows.info
Variable        Value
Kernel Base     0xf8024a000000
NTBuildLab      19041.1.amd64fre.vb_release.191206-1406
Is64Bit         True
```

---

## Pivoting from Processes and Sockets (`pstree`, `netscan`)

Start by mapping the active process hierarchy alongside open TCP/UDP sockets. Living-off-the-land loaders frequently abuse `rundll32.exe`, `regsvr32.exe`, or `powershell.exe` to load a malicious DLL—either from disk (`AppData\Local\Temp`) or remotely over SMB/WebDAV (`\\host\share\payload.dll`).

```bash
$ vol -f 192-Reveal.dmp windows.pstree
PID   PPID  ImageFileName   CreateTime
3692  1844  explorer.exe    2025-12-09 14:02:11.000000 UTC
* 4920 3692 powershell.exe  2025-12-09 14:08:44.000000 UTC
** 5184 4920 rundll32.exe   2025-12-09 14:09:02.000000 UTC

$ vol -f 192-Reveal.dmp windows.netscan | grep -E "ESTABLISHED|SYN_SENT"
Offset       Proto  LocalAddr       ForeignAddr        State        PID   Owner
0xc389104210 TCPv4  10.0.2.15:49812 198.51.100.77:443  ESTABLISHED  5184  rundll32.exe
```

A `rundll32.exe` child spawned by `powershell.exe` holding an `ESTABLISHED` HTTPS connection to an external IP is an immediate pivot target (`PID 5184`). Also cross-check `windows.cmdline --pid 5184` to see what arguments launched `rundll32.exe`, and `windows.psscan` if you suspect an `EPROCESS` was unlinked via DKOM.

---

## Hunting Anomalous DLLs (`dlllist`, `ldrmodules`, `malfind`)

Every Windows process tracks loaded modules inside its Process Environment Block (**PEB**) across three doubly-linked lists: `InLoadOrder`, `InMemoryOrder`, and `InInitializationOrder`.

1. **`windows.dlllist`** walks `InLoadOrderModuleList` and prints the full path on disk (or UNC/WebDAV path). Legitimate system DLLs live under `C:\Windows\System32` or `WinSxS`; anything running from `Temp`, `Users\Public`, or a WebDAV mount (`\Device\WebDavRedirector\...`) stands out immediately.
2. **`windows.ldrmodules`** cross-checks all three PEB lists against Virtual Address Descriptor (**VAD**) tree entries. If a malware injector calls `LdrpUnlinkEntry` to hide a DLL from `dlllist`, `ldrmodules` exposes `InLoad=False`, `InInit=False`, `InMem=False` while `MappedPath` still reveals the file mapping.
3. **`windows.malfind`** inspects VADs marked `PAGE_EXECUTE_READWRITE` (`RWX`) with no file backing—catching reflective DLL injection and raw shellcode.

```bash
$ vol -f 192-Reveal.dmp windows.dlllist --pid 5184 | grep -iv "system32"
PID   Process       Base        Size      Name          Path
5184  rundll32.exe  0x7ff91200  0x48000   update.dll    \Device\WebDavRedirector\198.51.100.77\davwwwroot\update.dll

$ vol -f 192-Reveal.dmp windows.ldrmodules --pid 5184 | grep -i "False"
PID   Process       Base        InLoad InInit InMem  MappedPath
5184  rundll32.exe  0x7ff91200  True   True   True   \Device\WebDavRedirector\198.51.100.77\davwwwroot\update.dll

$ vol -f 192-Reveal.dmp windows.malfind --pid 5184
PID   Process       Start VPN     End VPN       Protection              Hexdump
5184  rundll32.exe  0x1d4b20000   0x1d4b5ffff   PAGE_EXECUTE_READWRITE  4d 5a 90 00 03 00 00 00  MZ......
```

---

## Dumping the Module & Verifying Artifacts

Once you locate either a suspicious mapped DLL (`0x7ff91200`) or an unbacked `MZ` region (`0x1d4b20000`), dump it cleanly for static inspection and YARA scanning:

```bash
mkdir -p ./extracted_5184
vol -f 192-Reveal.dmp -o ./extracted_5184 windows.dumpfiles --pid 5184
sha256sum ./extracted_5184/*update.dll*
```

You can also pair extracted memory artifacts with a quick YARA check to hunt across other dumped regions or endpoints:

```yara
rule Suspicious_WebDAV_DLL_InMemory_Indicators {
    meta:
        description = "Detects WebDAV staging paths or reflective loader export strings in dumped artifacts"
        author = "SuiiKawaii"
    strings:
        $webdav = "\\Device\\WebDavRedirector\\" ascii wide nocase
        $dav_unc = "\\\\DavWWWRoot\\" ascii wide nocase
        $refl = "ReflectiveLoader" ascii
    condition:
        uint16(0) == 0x5A4D and ($webdav or $dav_unc or $refl)
}
```

---

## Key Memory Triage Takeaways

- **Correlate `netscan` with `pstree` first:** External sockets owned by LOLBins (`rundll32.exe`, `regsvr32.exe`, `mshta.exe`) narrow thousands of loaded DLLs down to one PID in seconds.
- **Don't rely solely on `dlllist`:** Always pair it with `ldrmodules` (to catch PEB unlinking) and `malfind` (to catch reflective/unbacked `RWX` injections).
- **Disable WebClient if unused:** Stopping and disabling the Windows `WebClient` service closes the WebDAV DLL-execution vector commonly abused via `rundll32.exe`.

---

## Thanks for reading!

Happy RAM hunting — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
