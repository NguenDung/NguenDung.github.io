---
title: "Living-off-the-Land (LOLBins) Threat Hunting & WDAC / AppLocker Controls"
description: "Detecting certutil, mshta, and rundll32 abuse and enforcing application allowlists — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-10-28"
slug: "playbook-lolbins-hunting-and-applocker-wdac"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "blue-team", "sysmon", "threat-hunting"]
featured: false
comments: true
readingTime: 6
---

During SOC triage, few alerts look more innocent on paper than `certutil.exe` or `mshta.exe` launching out of `C:\Windows\System32` with a valid Microsoft Authenticode signature. Traditional path-based allowlists wave it straight through, and signature checks pass without a blink—yet five seconds later, `winhttp.dll` opens an outbound TLS session to a newly registered domain and drops an encoded stage into `%ProgramData%`.

Containing **Living-off-the-Land Binaries (LOLBins)** requires pairing **context-rich endpoint telemetry** (parent lineage, PE `OriginalFileName`, DLL loads, and socket events) with **kernel-enforced application control** via App Control for Business (WDAC) and AppLocker.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Why Dual-Use Microsoft Binaries Slip Past Legacy Controls

Windows ships dozens of native administrative utilities—`certutil.exe`, `mshta.exe`, `rundll32.exe`, `regsvr32.exe`, `bitsadmin.exe`, `msiexec.exe`—whose legitimate code wraps powerful subsystems like `urlmon.dll`, `wininet.dll`, `mshtml.dll`, and COM scriptlets. Blocking them blindly breaks software deployment or PKI troubleshooting, while trusting `%WINDIR%\*` blindly leaves an open execution lane.

```text
+--------------------+     Parent/Args     +-------------------------+     PE Metadata
| Suspicious Spawn   | ------------------> | Process Telemetry       | -> OriginalFileName
| (winword -> mshta) |     (Sysmon 1)      | (4688 + Sysmon 1/7/3/22)|    + ProcessGuid
+--------------------+                     +------------+------------+
                                                        |
                                                        v
+--------------------+     Event 3076      +------------+------------+
| WDAC / AppLocker   | <------------------ | SIEM Sigma Correlation  |
| (Block + Audit)    |   Tune Exceptions   | (Lineage + Net + DLL)   |
+--------------------+                     +-------------------------+
```

Three evasion habits consistently defeat shallow rules:

- **Binary renaming and copying:** Copying `C:\Windows\System32\certutil.exe` to `C:\Users\Public\svchost_upd.exe` breaks every detection that only matches `Image|endswith: '\certutil.exe'`. The PE version resource (`OriginalFileName` in Sysmon Event ID 1) stays `CertUtil.exe` even when the filename on disk changes.
- **Flag normalization tricks:** `certutil.exe` accepts `/urlcache`, `-urlcache`, and even mixed-case variations; `rundll32.exe` supports ordinal entrypoints (`evil.dll,#1`) or `javascript:` protocol handlers routed through `mshtml.dll`.
- **Writable directories inside `C:\Windows`:** Default AppLocker rules allow `%WINDIR%\*` for standard users, which accidentally permits execution from user-writable subfolders like `C:\Windows\Temp`, `C:\Windows\Tasks`, and `C:\Windows\Tracing` unless explicitly excluded.

---

## How Key LOLBins Abuse Windows Subsystems (and Leave Artifacts)

Understanding the underlying OS APIs explains both why these tools work for attackers and where forensic artifacts land even if command-line logs are noisy:

- **`certutil.exe` (`cryptnet.dll` / `CryptRetrieveObjectByUrl`):** When invoked with `-urlcache -split -f http://...`, `certutil` uses Windows CryptoAPI's URL retrieval path—originally built for CRL and AIA certificate fetching—and caches downloaded bytes inside `%LOCALAPPDATA%Low\Microsoft\CryptnetUrlCache\Content\` and `MetaData\`. Even after an operator deletes their staged payload in `%TEMP%`, `CryptnetUrlCache` entries frequently preserve the source URL and file hash.
- **`mshta.exe` (`mshtml.dll` + `jscript.dll` / `vbscript.dll`):** Executes HTML Applications (`.hta`) or inline `javascript:` / `vbscript:` URIs outside modern browser sandboxes with full WScript/ActiveX COM access (`WScript.Shell`, `Scripting.FileSystemObject`). Because `mshta.exe` spins up a script engine inside its own process, anomalous `ImageLoad` events for `scrobj.dll` or `vbscript.dll` paired with an Office or Explorer parent are immediate red flags.
- **`rundll32.exe` (`DllMain` / Exported Stubs & `advpack.dll`):** Designed to invoke functions exported with the `CALLBACK` (`HWND, HINSTANCE, LPSTR, int`) signature, `rundll32` also happily invokes ordinal exports (`#1`) or helper DLLs like `advpack.dll` (`LaunchINFSection`) and `ieadvpack.dll` to parse `.inf` files or spawn COM scriptlets without touching `cmd.exe`.
- **`regsvr32.exe` (`/s /n /u /i:http://... scrobj.dll`):** Bypasses `DllRegisterServer` (`/n`) and calls `DllInstall` (`/i`) directly against a remote `.sct` XML scriptlet via `scrobj.dll`, pulling payloads over HTTP/HTTPS while leaving zero PE binary dropped on disk.

---

## High-Signal Sysmon Telemetry Without SIEM Noise

Security Event `4688` (with command-line auditing enabled) records process launches, but lacks DLL load and network correlation. **Sysmon** links **ProcessCreate (ID 1)**, **ImageLoaded (ID 7)**, **NetworkConnect (ID 3)**, and **DnsQuery (ID 22)** through a shared `ProcessGuid`—letting you audit network and script-engine loads selectively on high-risk dual-use binaries:

```xml
<Sysmon schemaversion="4.90">
  <EventFiltering>
    <RuleGroup name="LOLBin_Network_Audit" groupRelation="or">
      <NetworkConnect onmatch="include">
        <Image condition="end with">\certutil.exe</Image>
        <Image condition="end with">\mshta.exe</Image>
        <Image condition="end with">\rundll32.exe</Image>
        <Image condition="end with">\regsvr32.exe</Image>
      </NetworkConnect>
    </RuleGroup>
    <RuleGroup name="LOLBin_DNS_Audit" groupRelation="or">
      <DnsQuery onmatch="include">
        <Image condition="end with">\certutil.exe</Image>
        <Image condition="end with">\mshta.exe</Image>
      </DnsQuery>
    </RuleGroup>
    <RuleGroup name="LOLBin_Scripting_DLLs" groupRelation="or">
      <ImageLoad onmatch="include">
        <ImageLoaded condition="end with">\scrobj.dll</ImageLoaded>
        <ImageLoaded condition="end with">\mshtml.dll</ImageLoaded>
      </ImageLoad>
    </RuleGroup>
  </EventFiltering>
</Sysmon>
```

Logging `scrobj.dll` and `mshtml.dll` loads is particularly revealing: even if an attacker renames a binary or proxies execution through a less-monitored host, loading COM scriptlet engines outside known browsers stands out immediately.

---

## Hunting Anomalous Lineage and Renamed Utilities

Rather than alerting on every `certutil` invocation, hunt for **context mismatches**: Office apps (`winword.exe`, `excel.exe`, `outlook.exe`) or browsers spawning script/transfer tools, `rundll32.exe` pointing to `%APPDATA%` or `%TEMP%`, or binaries executing from renamed copies.

This **Sigma** rule pairs `Image` and PE `OriginalFileName` so renamed `certutil.exe` copies do not slip past filename checks:

```yaml
title: Suspicious Certutil Download or Decode Activity (Including Renamed Copies)
id: 7a3f9b2c-41e8-4d91-9a1e-8c5f2d1104a2
status: stable
description: Detects certutil.exe usage (by path or PE OriginalFileName) with remote fetch or decode flags.
logsource:
  category: process_creation
  product: windows
detection:
  selection_img:
    - Image|endswith: '\certutil.exe'
    - OriginalFileName: 'CertUtil.exe'
  selection_flags:
    CommandLine|contains:
      - 'urlcache'
      - 'verifyctl'
      - '-decode'
      - '/decode'
      - '-decodehex'
      - '/decodehex'
  condition: selection_img and selection_flags
falsepositives:
  - Legitimate PKI CRL diagnostics by domain administrators
level: high
tags:
  - attack.defense_evasion
  - attack.t1140
  - attack.t1105
```

From a PowerShell triage console, inspect recent renamed-binary mismatches or Office-spawned child processes directly in the Sysmon log:

```powershell
# Check Sysmon Event ID 1 where OriginalFileName is CertUtil.exe/mshta.exe but path differs
Get-WinEvent -LogName 'Microsoft-Windows-Sysmon/Operational' -FilterXPath "*[System[(EventID=1)]]" -MaxEvents 500 |
  ForEach-Object { [xml]$_.ToXml() } |
  Where-Object {
    ($_.Event.EventData.Data | Where-Object Name -eq 'OriginalFileName').'#text' -in @('CertUtil.exe', 'MSHTA.EXE')
  } |
  Select-Object @{N='Image';E={($_.Event.EventData.Data | Where-Object Name -eq 'Image').'#text'}},
                @{N='Parent';E={($_.Event.EventData.Data | Where-Object Name -eq 'ParentImage').'#text'}},
                @{N='Cmd';E={($_.Event.EventData.Data | Where-Object Name -eq 'CommandLine').'#text'}}
```

---

## Preventing Execution with WDAC and AppLocker Guardrails

Detection still lets the first payload run. **App Control for Business (WDAC)** blocks unauthorized binaries and scripts inside the Windows kernel (`ci.dll`) before `CreateProcess` completes, and supports **Microsoft's Recommended Block Rules**—a curated deny policy covering abusable signed binaries (`mshta.exe`, `wmic.exe`, `certutil.exe` where unneeded) and vulnerable drivers.

Always roll out WDAC using a **Base Policy + Supplemental Policy** split in **Audit Mode (Option 3)** first so line-of-business updates don't break endpoints. The Base Policy locks down OS binaries, signed Microsoft components, and **Dynamic Code Security** (enforcing signed PowerShell/MSI execution under Constrained Language Mode), while separate Supplemental Policies—linked by `BasePolicyID` GUID—authorize third-party enterprise signers or **Managed Installers** (such as Intune or SCCM, which stamp deployed binaries with an NTFS extended attribute verified by AppID). That separation lets platform teams ship new LOB app signers without re-compiling or re-auditing the core OS trust baseline.

Also keep **HVCI (Hypervisor-Protected Code Integrity)** enabled alongside WDAC where hardware supports it: WDAC stops unauthorized user-mode LOLBins and script hosts, while HVCI ensures unsigned kernel-mode driver exploits cannot disable `ci.dll` policy enforcement in memory.

```powershell
# 1. Build a publisher-anchored base policy from a clean golden image
New-CIPolicy -Level Publisher -Fallback Hash `
  -FilePath .\BasePolicy.xml -ScanPath C:\Windows -UserPEs

# 2. Merge Microsoft's Recommended Block Rules and keep Audit Mode (Option 3) enabled
Merge-CIPolicy -PolicyPaths .\BasePolicy.xml, .\MicrosoftRecommendedBlockRules.xml `
  -OutputFilePath .\MergedAuditPolicy.xml
Set-RuleOption -FilePath .\MergedAuditPolicy.xml -Option 3
ConvertFrom-CIPolicy .\MergedAuditPolicy.xml .\SIPolicy.p7b

# 3. Review CodeIntegrity Audit blocks (3076 = user-mode, 3077 = enforced) before removing Option 3
Get-WinEvent -LogName 'Microsoft-Windows-CodeIntegrity/Operational' `
  -FilterXPath "*[System[(EventID=3076 or EventID=3077)]]" -MaxEvents 25 |
  Select-Object TimeCreated, Id, Message
```

For environments still phasing in WDAC—or as user-session defense-in-depth—enforce **AppLocker** `Exe` and `Script` rules with explicit `<Exceptions>` that carve out high-risk LOLBins and writable `%WINDIR%` subdirectories:

```xml
<RuleCollection Type="Exe" EnforcementMode="AuditOnly">
  <FilePathRule Id="921cc481-6e17-4653-8f75-050b80acca20"
                Name="Allow Program Files" Description="Standard installed apps"
                UserOrGroupSid="S-1-1-0" Action="Allow">
    <Conditions>
      <FilePathCondition Path="%PROGRAMFILES%\*" />
    </Conditions>
  </FilePathRule>
  <FilePathRule Id="a61c8b2c-a319-4cd0-9690-d2177cad7b51"
                Name="Allow Windows (with Hardened Exceptions)" Description="Deny abusable LOLBins and writable subfolders for standard users"
                UserOrGroupSid="S-1-5-32-545" Action="Allow">
    <Conditions>
      <FilePathCondition Path="%WINDIR%\*" />
    </Conditions>
    <Exceptions>
      <FilePathCondition Path="%WINDIR%\System32\mshta.exe" />
      <FilePathCondition Path="%WINDIR%\SysWOW64\mshta.exe" />
      <FilePathCondition Path="%WINDIR%\Temp\*" />
      <FilePathCondition Path="%WINDIR%\Tasks\*" />
      <FilePathCondition Path="%WINDIR%\Tracing\*" />
    </Exceptions>
  </FilePathRule>
</RuleCollection>
```

Keep pilot groups in Audit Mode for 14–30 days while watching CodeIntegrity `3076` and AppLocker `8003`/`8006` logs. Pair WDAC with Microsoft Defender **Attack Surface Reduction (ASR)** rules—specifically blocking Office applications from creating child processes or injecting code—and disable legacy `.hta`/`.vbs` file associations via Group Policy. For operational utilities that cannot yet be removed everywhere (such as `rundll32.exe` for legacy printer or control-panel handlers), keep Sysmon parent-child and network alerts active as compensating telemetry.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)
