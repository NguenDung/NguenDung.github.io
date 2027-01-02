---
title: "CyberDefenders — Malicious Office Document Triage with `olevba` & `mraptor`"
description: "Extracting VBA macros, auto-execution triggers (`AutoOpen`), and external template injection links from Office documents safely without opening Word."
pubDate: "2023-08-01"
slug: "blueteam-office-macro-oletools-static-triage"
category: "Forensics"
series: "blueteam"
seriesOrder: 10
difficulty: "Intermediate"
tags: ["cyberdefenders","forensics","phishing","yara","blue-team"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 4
---

Konmachi! **SuiiKawaii** here — phishing attachments remain one of the most common initial-access vectors in blue-team labs and enterprise SOC queues. The golden rule of document forensics is simple: **never open a suspicious `.doc`, `.docm`, `.xlsm`, or `.docx` inside Microsoft Office**—even in a VM if you only need fast static IOCs first. With `oletools` and basic OOXML inspection, we can extract VBA macros, auto-execution hooks, and remote template URLs safely in seconds.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## Threat Model: Legacy OLE2 vs. Modern OOXML

Malicious Office documents generally abuse one of two file formats:

| Format | Container Structure | Common Malicious Techniques |
|---|---|---|
| **OLE2 Binary (`.doc`, `.xls`)** | Compound Binary File (`D0 CF 11 E0`) with `Macros/VBA` streams | Embedded VBA macros with `AutoOpen`/`Document_Open`, stomped P-code (`VBA Stomping`), or obfuscated `Shell()`/`WScript.Shell` calls |
| **OOXML (`.docx`, `.docm`, `.xlsm`)** | Standard ZIP archive containing XML parts and `_rels/*.rels` | `vbaProject.bin` inside `.docm`/`.xlsm`, or **Remote Template Injection** in `.docx` (`word/_rels/settings.xml.rels` pointing to an external `.dotm` URL) |

Notice that a plain `.docx` file cannot store embedded VBA macros directly—so adversaries abuse `settings.xml.rels` with `TargetMode="External"` to fetch a macro-enabled `.dotm` template over HTTP/SMB when the document opens!

---

## Phase 1: Quick Triage with `oleid` & `mraptor`

Start every document triage inside an isolated analysis container or read-only directory by fingerprinting the file structure with `oleid` and running `mraptor` (MacroRaptor), which evaluates whether a macro combines **AutoExec triggers**, **Write**, and **Execute** primitives:

```bash
# 1. Compute immutable hashes and inspect container metadata before parsing
sha256sum suspect_invoice.docm
file suspect_invoice.docm

# 2. Check container indicators (Encrypted? Macros? External relationships?)
oleid suspect_invoice.docm

# 3. Run MacroRaptor heuristic check (flags A=AutoExec, W=Write, X=Execute)
mraptor suspect_invoice.docm
```

Sample `mraptor` output flags dangerous capability combinations without executing a single line of VBA:

```text
MacroRaptor 0.56 - http://decalage.info/python/oletools
Flags: A=AutoExec, W=Write, X=Execute
----------+-----+--------------------------------------------------------------
Result    |Flags|File
----------+-----+--------------------------------------------------------------
SUSPICIOUS|A X  |suspect_invoice.docm
```

---

## Phase 2: Extracting & Deobfuscating VBA with `olevba`

Once `oleid` or `mraptor` confirms macros are present, extract the full VBA source and decode common string obfuscations (`Chr()`, hex strings, Base64, Dridex/StrReverse patterns) using `olevba`:

```bash
# Extract VBA streams, decode obfuscated strings, and show IOC summary table
olevba --decode --reveal suspect_invoice.docm
```

Pay close attention to two sections at the bottom of `olevba`'s output:
- **`AutoExec` keywords:** `Document_Open`, `AutoOpen`, `Workbook_Open`, `Auto_Open`, or ActiveX triggers like `InkPicture1_Painted` (which fire without classic `AutoOpen` names).
- **Suspicious API / IOC keywords:** `CreateObject`, `WScript.Shell`, `MSXML2.XMLHTTP`, `URLDownloadToFileA`, `Environ`, `CallByName`, and `VirtualAlloc`.

### Checking `.docx` Files for Remote Template Injection

If `olevba` reports **no macros** on a suspicious `.docx` file, do not mark it benign yet! Unzip the OOXML package into a temporary inspection folder and grep `_rels/` for `External` targets:

```bash
# Inspect OOXML relationships without opening Word
unzip -l suspect_resume.docx | grep -E '\.rels|vbaProject'
unzip -p suspect_resume.docx word/_rels/settings.xml.rels | xmllint --format -
```

If you see `Type=".../attachedTemplate"` alongside `Target="https://..."` and `TargetMode="External"`, you have caught remote template injection!

---

## Phase 3: Detecting Indicators at Scale with YARA

To catch similar phishes at the mail gateway or EDR ingestion pipeline, convert recurring macro stream markers and external-template XML signatures into a YARA rule:

```yara
rule Office_Suspicious_AutoExec_Or_ExternalTemplate {
    meta:
        description = "Detects Office VBA auto-exec patterns or OOXML external attachedTemplate links"
        author = "SuiiKawaii"
        severity = "high"
    strings:
        $ole_magic = { D0 CF 11 E0 A1 B1 1A E1 }
        $zip_magic = { 50 4B 03 04 }
        $vba_auto1 = "AutoOpen" ascii nocase
        $vba_auto2 = "Document_Open" ascii nocase
        $vba_exec1 = "WScript.Shell" ascii nocase
        $vba_exec2 = "Powershell" ascii nocase
        $ext_tmpl  = "attachedTemplate" ascii
        $ext_mode  = "TargetMode=\"External\"" ascii
    condition:
        ($ole_magic at 0 and (any of ($vba_auto*)) and (any of ($vba_exec*))) or
        ($zip_magic at 0 and $ext_tmpl and $ext_mode)
}
```

---

## Defensive & Endpoint Hardening Checklist

- **Enforce Mark-of-the-Web (MotW) macro blocking:** Keep Microsoft's default internet-origin macro block enabled so files downloaded from email or browsers cannot execute VBA via "Enable Content".
- **Deploy Attack Surface Reduction (ASR) rules:** Block all Office applications from creating child processes (`cmd.exe`, `powershell.exe`, `mshta.exe`, `wscript.exe`) and block Win32 API calls from Office macros.
- **Strip or quarantine external `attachedTemplate` links:** Configure secure email gateways to inspect OOXML `_rels/settings.xml.rels` for `TargetMode="External"` URLs before delivery.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)
