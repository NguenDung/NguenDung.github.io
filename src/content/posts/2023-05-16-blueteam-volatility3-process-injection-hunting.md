---
title: "CyberDefenders — Volatility 3 RAM Forensics: Hunting Process Injection (`malfind`)"
description: "Using `windows.pstree`, `windows.malfind`, `windows.netscan`, and `windows.cmdline` to uncover hollowed processes and fileless payloads in memory dumps."
pubDate: "2023-06-03"
slug: "blueteam-volatility3-process-injection-hunting"
category: "Forensics"
series: "blueteam"
seriesOrder: 8
difficulty: "Advanced"
tags: ["cyberdefenders","forensics","volatility","disk-memory","threat-hunting"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 5
---

Konmachi!! **SuiiKawaii** here! ✨ Fileless implants, reflective DLL loaders, and process hollowing are built specifically to leave zero suspicious binaries on disk. The moment they execute, however, Windows memory management exposes them: unbacked `PAGE_EXECUTE_READWRITE` virtual address descriptors (VADs), broken parent-child lineages, and orphaned sockets all live inside RAM. Let's walk through a structured **Volatility 3** hunting workflow for isolating injected code without drowning in false positives.

![Suisei Intro](/assets/images/aboutme/suisei.gif)

---

## 1. Threat Model: Why Injection Leaves Fingerprints in RAM

Legitimate Windows executables and DLLs are loaded by the kernel section manager as **image-backed memory** (`MEM_IMAGE`), mapped from a file on disk with strict `RX` (`.text`) and `RW` (`.data`) permissions. When an attacker performs classic `VirtualAllocEx` + `WriteProcessMemory` + `CreateRemoteThread`, reflective DLL injection, or process hollowing:

1. **Memory is private, not file-backed (`PrivateMemory: 1`):** No backing `FileObject` path exists in the VAD node.
2. **Permissions are overly permissive (`PAGE_EXECUTE_READWRITE`):** Both writable and executable at once so the loader can write shellcode or decrypt a PE in place and jump into it.
3. **PE headers or shellcode stubs sit at the region base:** Reflectively loaded modules often retain `4D 5A` (`MZ`) or `55 8B EC` / `FC 48 83 E4` position-independent stubs right at page offset `0x0`.

---

## 2. Step 1 — Triage Process Lineage & Command Lines

Never jump straight to `malfind` on an unfamiliar RAM image—first build a baseline with `windows.pstree` and `windows.cmdline` so you recognize parent-child spoofing and hollowing targets (such as `svchost.exe` spawned by `explorer.exe` instead of `services.exe`, or a suspended `notepad.exe` with no user document):

```bash
$ vol -f memory.raw windows.pstree
PID     PPID    ImageFileName     Offset(V)          Threads   Handles   CreateTime
4       0       System            0xfa80019b1040     112       548       2023-05-29 08:11:02
* 528   4       smss.exe          0xfa80024d8b30     2         30        2023-05-29 08:11:03
* 692   684     services.exe      0xfa8002c11060     9         215       2023-05-29 08:11:08
** 844  692     svchost.exe       0xfa8002d44b30     22        490       2023-05-29 08:11:09
* 2140  2096    explorer.exe      0xfa800349a060     36        912       2023-05-29 08:12:41
** 4128 2140    svchost.exe       0xfa80039f2b30     6         134       2023-05-29 08:19:54

$ vol -f memory.raw windows.cmdline --pid 4128
PID     Process         Args
4128    svchost.exe     C:\Windows\System32\svchost.exe
```

PID `4128` (`svchost.exe`) screams anomaly on two fronts: its parent is `explorer.exe` (`2140`) rather than `services.exe` (`692`), and its command line lacks the mandatory `-k <ServiceGroup>` argument—classic indicators of process hollowing or masquerading.

---

## 3. Step 2 — Hunting RWX Unbacked Segments with `malfind`

Now target `windows.malfind` (optionally scoped with `--pid 4128` once a suspect is identified, or run globally and filtered) and pass `-o ./extracted --dump` to carve every suspicious VAD to disk for static inspection:

```bash
$ mkdir -p ./extracted
$ vol -f memory.raw -o ./extracted windows.malfind --pid 4128 --dump
PID   Process     Start VPN    End VPN      Tag   Protection              CommitCharge  PrivateMemory  File output
4128  svchost.exe 0x1b40000    0x1b7ffff    VadS  PAGE_EXECUTE_READWRITE  42            1              pid.4128.vad.0x1b40000-0x1b7ffff.dmp

Hexdump:
4d 5a 90 00 03 00 00 00  04 00 00 00 ff ff 00 00    MZ..............
b8 00 00 00 00 00 00 00  40 00 00 00 00 00 00 00    ........@.......
...
Disassembly:
0x1b40000: dec ebp
0x1b40001: pop edx
0x1b40002: nop
```

Notice two nuances here:
- **True positives:** `VadS` + `PAGE_EXECUTE_READWRITE` + `PrivateMemory: 1` containing `4d 5a` (`MZ`) confirms a manually mapped PE/DLL inside `svchost.exe` without going through `LoadLibrary`.
- **Filtering false positives:** Managed runtimes (.NET CLR), browsers (Chrome/Edge V8 JIT), and JavaScript engines legitimately allocate `RWX` private regions filled with JIT-compiled code (random-looking machine instructions, *no* `MZ` header). Always cross-check `malfind` hits against `windows.dlllist` / `windows.ldrmodules` and network telemetry before declaring compromise.

---

## 4. Step 3 — Correlating Sockets & Unlinked Modules

An injected implant rarely sits idle; check `windows.netscan` for active connections or listening ports owned by PID `4128`, and run `windows.ldrmodules` to spot modules hidden from the PEB loader lists (`InLoad`, `InInit`, `InMem` all `False`):

```bash
$ vol -f memory.raw windows.netscan | grep -E "4128|ESTABLISHED"
0xfa8003b8c010  TCPv4  10.10.24.15  49812  198.51.100.88  443  ESTABLISHED  4128  svchost.exe

$ vol -f memory.raw windows.ldrmodules --pid 4128 | grep -i "False"
4128  svchost.exe  0x000001b40000  False  False  False  \
```

With an active outbound TLS socket to `198.51.100.88:443` tied directly to PID `4128` and the carved dump `pid.4128.vad.0x1b40000-0x1b7ffff.dmp`, we can finish triage safely offline with `strings` or a targeted YARA rule:

```yara
rule Injected_Reflective_PE_Stub {
    meta:
        description = "Detects carved private VAD regions containing an unbacked PE header"
    strings:
        $mz = { 4D 5A 90 00 03 00 00 00 }
        $pe = "This program cannot be run in DOS mode"
        $refl = "ReflectiveLoader" ascii
    condition:
        $mz at 0 and $pe and $refl
}
```

```bash
$ yara -s reflective_hunt.yar ./extracted/pid.4128.vad.0x1b40000-0x1b7ffff.dmp
Injected_Reflective_PE_Stub ./extracted/pid.4128.vad.0x1b40000-0x1b7ffff.dmp
0x0:$mz: 4D 5A 90 00 03 00 00 00
0x4e:$pe: This program cannot be run in DOS mode
0x1a420:$refl: ReflectiveLoader
```

---

## 5. Blue-Team Memory Hunting Checklist

- **Always baseline process lineage first:** Flag `svchost.exe`, `lsass.exe`, `csrss.exe`, and `services.exe` with unexpected parents, paths outside `System32`, or missing service-group flags.
- **Triangulate `malfind` hits:** Require corroboration from `ldrmodules`, `netscan`, `handles`, or `cmdline` before escalating JIT `RWX` allocations as incidents.
- **Carve and hash dumped VADs:** Compute SHA-256 hashes and extract C2 IOCs from `--dump` artifacts inside an isolated forensics VM—never execute extracted binaries on an analyst workstation.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/behemoth/sui.gif)
