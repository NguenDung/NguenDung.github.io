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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ In this blue-team playbook we cover **Living-off-the-Land (LOLBins) Threat Hunting & WDAC / AppLocker Controls**, focusing on **high-signal telemetry for dual-use signed Windows binaries** and **enforcing cryptographic application control policies**.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Why Signed Windows Utilities Bypass Naive Allowlists

Windows ships with dozens of Microsoft-signed utilities—known as **LOLBins** (Living-off-the-Land Binaries) when abused outside their administrative purpose—such as `certutil.exe`, `mshta.exe`, `rundll32.exe`, `regsvr32.exe`, and `bitsadmin.exe`. Because they reside in `C:\Windows\System32` and carry valid Microsoft Authenticode signatures:

- **Default allowlists permit them:** Legacy publisher rules or path-based allowlists (`%WINDIR%\*`) trust these binaries unconditionally.
- **Process names alone are noisy:** Normal IT tooling, software installers, and certificate auto-enrollment scripts legitimately invoke them.

Effective defense therefore pairs **behavioral threat hunting** (parent-child lineage, command-line anomalies, and unexpected outbound network connections) with **application control** (WDAC + Microsoft Recommended Block Rules / AppLocker).

---

## Telemetry Foundations: Sysmon & Windows Event Logs

Standard Windows Security Event `4688` (with command-line auditing enabled) captures process creation, while **Sysmon** adds critical correlation signals—specifically **ImageLoaded (ID 7)**, **NetworkConnect (ID 3)**, and **DnsQuery (ID 22)**—tied together by `ProcessGuid`.

```xml
<!-- Sysmon excerpt: focus high-signal process & network telemetry on dual-use binaries -->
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
  </EventFiltering>
</Sysmon>
```

Capturing `NetworkConnect` and `DnsQuery` specifically for binaries that rarely need arbitrary internet access immediately surfaces anomalous behavior without flooding your SIEM.

---

## Threat Hunting Queries for Anomalous LOLBin Lineage

When hunting across Sysmon or EDR telemetry, look for **context mismatches** rather than isolated binary names:

1. **Office or browser spawning interpreters/utilities:** `winword.exe`, `excel.exe`, `outlook.exe`, or `acrord32.exe` spawning `mshta.exe`, `certutil.exe`, or `rundll32.exe`.
2. **Protocol or URL flags on local utilities:** `certutil.exe` invoked with `-urlcache`, `-verifyctl`, or `-decode` from user-writable paths (`\Users\`, `\ProgramData\`).
3. **Unusual script/DLL entry points:** `rundll32.exe` loading files from `%TEMP%`, `%APPDATA%`, or invoking script-protocol handlers (`javascript:`, `vbscript:`).

Here is a portable **Sigma** detection rule targeting suspicious `certutil.exe` invocation patterns for SIEM ingestion:

```yaml
title: Suspicious Certutil Command-Line or Lineage Activity
id: 7a3f9b2c-41e8-4d91-9a1e-8c5f2d1104a2
status: stable
description: Detects certutil.exe usage with remote fetch, cache, or decode flags indicative of staging.
logsource:
  category: process_creation
  product: windows
detection:
  selection_img:
    Image|endswith: '\certutil.exe'
  selection_flags:
    CommandLine|contains:
      - 'urlcache'
      - 'verifyctl'
      - '-decode'
      - '-decodehex'
  condition: selection_img and selection_flags
falsepositives:
  - Legitimate PKI CRL troubleshooting by system administrators
level: high
tags:
  - attack.defense_evasion
  - attack.t1140
  - attack.t1105
```

Pair this rule with a baseline allowlist of your PKI team's maintenance scripts so genuine admin diagnostics don't generate alert fatigue.

---

## Enforcing Application Control with WDAC & AppLocker

Detection catches abuse after execution begins; **App Control for Business (WDAC)** and **AppLocker** prevent unauthorized execution and block high-risk LOLBins outright.

### 1. WDAC Audit-to-Enforce Workflow
WDAC operates at the Windows kernel/CI level, enforces **Dynamic Code Security** (blocking unsigned scripts/MSIs), and supports **Microsoft's Recommended Block Rules**—which explicitly block known-abusable signed binaries (`mshta.exe`, `certutil.exe` if unused, `wmic.exe`, etc.) unless business-justified:

```powershell
# Generate a baseline WDAC policy from a clean golden workstation in Audit mode
New-CIPolicy -Level Publisher -Fallback Hash `
  -FilePath .\BasePolicy.xml -ScanPath C:\Windows -UserPEs

# Enable Audit Mode (Rule Option 3) and HVCI/Script Enforcement before enforcement
Set-RuleOption -FilePath .\BasePolicy.xml -Option 3   # Enabled:Audit Mode
ConvertFrom-CIPolicy .\BasePolicy.xml .\BasePolicy.bin

# Inspect CodeIntegrity Audit blocks (Event ID 3076) before removing Option 3
Get-WinEvent -LogName 'Microsoft-Windows-CodeIntegrity/Operational' `
  -FilterXPath "*[System[(EventID=3076 or EventID=3077)]]" -MaxEvents 20 |
  Select-Object TimeCreated, Id, Message
```

### 2. AppLocker Path & Publisher Guardrails
Where full WDAC isn't yet deployed (or as defense-in-depth for standard user sessions), configure AppLocker `Exe` and `Script` rules to deny execution from user-writable directories while scoping `mshta.exe` or `rundll32.exe` exceptions strictly to required admins:

```xml
<!-- AppLocker Exe rule collection: allow signed Windows/Program Files, avoid user-writable paths -->
<RuleCollection Type="Exe" EnforcementMode="AuditOnly">
  <FilePathRule Id="921cc481-6e17-4653-8f75-050b80acca20"
                Name="Allow Program Files" Description="Standard installed apps"
                UserOrGroupSid="S-1-1-0" Action="Allow">
    <Conditions>
      <FilePathCondition Path="%PROGRAMFILES%\*" />
    </Conditions>
  </FilePathRule>
  <FilePathRule Id="a61c8b2c-a319-4cd0-9690-d2177cad7b51"
                Name="Allow Windows (with Exceptions)" Description="Deny high-risk LOLBins for standard users"
                UserOrGroupSid="S-1-5-32-545" Action="Allow">
    <Conditions>
      <FilePathCondition Path="%WINDIR%\*" />
    </Conditions>
    <Exceptions>
      <FilePathCondition Path="%WINDIR%\System32\mshta.exe" />
      <FilePathCondition Path="%WINDIR%\SysWOW64\mshta.exe" />
      <FilePathCondition Path="%WINDIR%\Temp\*" />
      <FilePathCondition Path="%WINDIR%\Tasks\*" />
    </Exceptions>
  </FilePathRule>
</RuleCollection>
```

Notice the `<Exceptions>` block inside `%WINDIR%\*`: standard AppLocker defaults allow everything under `C:\Windows`, which leaves `C:\Windows\Temp` and `mshta.exe` open unless explicitly carved out!

---

## Verification & Rollout Guardrails

- **Always run a 14–30 day Audit phase:** Monitor CodeIntegrity Event ID `3076` (WDAC audit) and AppLocker Event ID `8003`/`8006` across pilot groups before flipping to `Enforced`.
- **Disable legacy Script Hosts where unused:** Restrict `.hta`, `.vbs`, and `.js` file associations or deploy Attack Surface Reduction (ASR) rules blocking Office child processes.
- **Hunt what you cannot block:** For utilities required by operations (like `rundll32.exe` for print/control-panel handlers), keep Sysmon parent-child and network alerts active.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)
