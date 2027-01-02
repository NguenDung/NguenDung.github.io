---
title: "HTB — Reel: Auditing Inbound Attachments & BloodHound ACL Graphs"
description: "Blocking legacy macro/RTF vectors and pruning over-privileged AD object ACLs — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-10-09"
slug: "htb-reel-phishing-rtf-and-ad-acl-hygiene"
category: "Forensics"
series: "hackthebox"
seriesOrder: 19
difficulty: "Advanced"
tags: ["hackthebox", "active-directory", "phishing", "blue-team"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 6
---

Rich Text Format looks deceptively harmless—just 7-bit ASCII braces and backslash control words—until you remember `\objdata` stores raw hexadecimal OLE binary streams that slip past macro-only email filters. Pair that ingress blind spot with Active Directory Access Control Lists that never show up in `Get-ADGroupMember`, and you get the exact intrusion pattern behind **HTB — Reel** (`HTB.LOCAL`): an inbound `.rtf` lure lands a user shell as `nico`, and a hidden `WriteOwner` -> `Backup_Admins` -> `WriteDacl` ACL chain turns that low-privilege session into full domain control.

![Suisei Intro](/assets/images/bandit/suipad.gif)

---

## Two Blind Spots in One Intrusion: RTF OLE Containers & Non-Membership AD Graphs

Defenders examining Reel quickly notice why standard perimeter and identity checklists miss both halves of the kill chain:

```text
[Email Gateway] ──.rtf (\objdata OLE2Link)──▶ winword.exe ──▶ mshta.exe (stager.hta)
                                                                       │
                                                            nico shell ▼
Domain Admins ◀── WriteDacl / Backup Path ◀── tom ◀── WriteOwner ──────┘
```

1. **Document Parser Blind Spot:** Because `.rtf` files do not use VBA macro streams (`vbaProject.bin`), policies that only strip `.docm` or block VBA macros let embedded OLE2 links pass straight to the user's endpoint.
2. **Directory Audit Blind Spot:** `nico` is **not** a member of `Backup_Admins` or `Domain Admins`. Every permission required for escalation lives inside discretionary ACLs (DACLs) rather than group membership tables.

---

## Dissecting `\objdata` and URL Monikers Without Detonating the Document

Never open an untrusted `.rtf` file inside an office suite to inspect it. Rich Text Format is structured text where `{\object\objautlink...\objdata ...}` blocks store hexadecimal-encoded OLE1/OLE2 compound payloads. Under the hood, the decoded binary begins with an OLE1 `ObjectHeader` (format ID `0x0002` for embedded vs `0x0001` for linked, plus the `ClassName` `"OLE2Link"`), followed by a serialized `IMoniker` stream carrying a URL moniker (`CLSID EAB22AC1-30C1-11CF-A7EB-0000C05BAE0B` / `79eac9e0-baf9-11ce-8c82-00aa004ba90b`). When Microsoft Word resolves that link (`CVE-2017-0199`), it issues an HTTP `GET` to the attacker's server; if the server replies with `Content-Type: application/hta`, Windows hands the payload directly to `mshta.exe`, executing arbitrary VBScript or JScript inside the user's session without touching VBA macros.

You can extract and inspect the full payload statically on an isolated Linux forensic workstation using `oletools` (`rtfobj`), `strings`, and a quick magic-byte check:

```bash
# Preserve chain-of-custody hash before parsing
sha256sum suspect_invoice.rtf > suspect_invoice.sha256

# Dump embedded OLE streams from RTF without executing anything
rtfobj -s all -d ./extracted_ole suspect_invoice.rtf

# Search both UTF-16LE and ASCII strings inside the extracted stream for remote stagers
strings -el ./extracted_ole/suspect_invoice.rtf_object_000018B2.raw
strings -a  ./extracted_ole/suspect_invoice.rtf_object_000018B2.raw | grep -Ei "http|mshta|htafile"
```

```text
rtfobj 0.60.1 - http://decalage.info/python/oletools
File: 'suspect_invoice.rtf' - size: 42180 bytes
---+----------+----------------------------------+-------------------------------
id |index     |OLE Object                        |OLE Package
---+----------+----------------------------------+-------------------------------
0  |000018B2h |format_id: 2 (Embedded)           |Not an OLE Package
   |          |class name: b'OLE2Link'           |
   |          |data size: 2560                   |
---+----------+----------------------------------+-------------------------------
Saving raw data in object #0 to ./extracted_ole/suspect_invoice.rtf_object_000018B2.raw
http://10.10.14.9/stager.hta
```

Watch out for a common real-world mail-gateway bypass: **extension spoofing**. Attackers routinely rename an RTF payload from `.rtf` to `.doc` (or `.docx`) because Microsoft Word dispatches parsers by leading file magic bytes (`{\rtf`) rather than the filename suffix. An email gateway that only blocks `.rtf` by extension lets renamed RTF lures walk right into the inbox. In incident triage, verify magic bytes across quarantined attachments directly with Python (`python3 -c "import pathlib; [print(p) for p in pathlib.Path('./quarantine').glob('*') if p.is_file() and p.read_bytes().startswith(b'{\\rtf')]"`).

Also keep in mind that `rtfobj` handles obfuscated hex whitespace and nested `\binN` runs inside `\objdata`, whereas naive `grep` searches across raw `.rtf` text miss payloads split by line breaks or RTF comments (`{\*\...}`).

---

## How `WriteOwner` Breaks Group-Based Access Reviews

Once the HTA stager gives an adversary `nico`'s session, BloodHound uncovers a multi-hop ACL graph that standard PowerShell group audits cannot see: `nico` holds **`WriteOwner`** over `tom`, and `tom` chains onward through `Backup_Admins` and **`WriteDacl`** toward Tier 0.

Understanding Windows Security Descriptor mechanics explains why `WriteOwner` is equivalent to full control over an AD object, even when `nico` initially has **zero** read or write permissions on `tom`'s attributes:

1. Every Active Directory object carries a Security Descriptor containing an `Owner` SID, `Group` SID, `DACL`, and `SACL`.
2. Holding `WriteOwner` permits changing the `Owner` SID to `nico`'s own SID—without needing `GenericWrite` or `WriteProperty` on anything else.
3. By Windows kernel/AD design, the current `Owner` of an object implicitly holds `READ_CONTROL` and **`WRITE_DAC`**, allowing `nico` to append a `GenericAll` ACE for themselves—then reset `tom`'s password, add a targeted Kerberoasting SPN (`servicePrincipalName`), or modify logon script attributes (`scriptPath`).

From `tom`, the graph crosses a second classic privilege boundary: **`Backup_Admins`** and backup/replication delegation. Even when an account is not in `Domain Admins`, membership in `Backup Operators` or delegated backup rights (`SeBackupPrivilege` on a DC) allows reading `ntds.dit` and `SYSTEM` registry hives via Volume Shadow Copy (`vssadmin` / `diskshadow`), while `WriteDacl` on privileged objects allows direct `DCSync` ACE injection.

Note another subtle catch: **`AdminSDHolder` (`SDProp`) only refreshes ACLs every 60 minutes on protected privileged accounts and groups**. Intermediate non-admin user objects like `tom` do not inherit `AdminSDHolder` protection, so rogue delegated ACEs persist indefinitely until explicitly audited and removed—and `WriteOwner` abuse on non-protected accounts stays completely quiet unless `Event ID 5136` / `4670` (permissions modified) is monitored on user objects as well as Tier-0 groups.

Query BloodHound (Neo4j) routinely for shortest non-membership ACL edges reaching high-value groups, and verify explicit non-inherited ACEs directly on the Domain Controller:

```cypher
// Find shortest non-group-membership ACL paths to high-value AD targets
MATCH p = shortestPath(
  (u:User)-[:WriteOwner|WriteDacl|GenericAll|GenericWrite|AddMember*1..6]->(t:Group {highvalue:true})
)
WHERE NOT u.name STARTS WITH "KRBTGT"
RETURN p LIMIT 25
```

```powershell
# Audit explicit (non-inherited) WriteOwner / WriteDacl / GenericAll ACEs on AD users
Get-ADUser -Filter * | ForEach-Object {
    $dn = $_.DistinguishedName
    (Get-Acl "AD:$dn").Access | Where-Object {
        -not $_.IsInherited -and
        $_.ActiveDirectoryRights -match "WriteOwner|WriteDacl|GenericAll" -and
        $_.IdentityReference -notmatch "^(NT AUTHORITY|BUILTIN\\Administrators|.*\\Domain Admins|.*\\Enterprise Admins)"
    } | Select-Object @{N='Target';E={$dn}}, IdentityReference, ActiveDirectoryRights
}
```

---

## Mail-Perimeter YARA Signatures & Endpoint Process Guardrails

At the email boundary, inspecting magic bytes rather than extensions catches both `.rtf` and disguised `.doc` lures. Deploy a YARA rule matching the `{\rtf` header at offset `0` alongside `\objdata` and hex-encoded `OLE2Link` / `hta` / UTF-16LE `http` strings:

```yara
rule Suspicious_RTF_OLE2Link_HTA_Stager
{
    meta:
        author = "SuiiKawaii Blue-Team Notes"
        description = "Detects RTF files containing embedded OLE2Link objects and HTA/HTTP monikers"
        severity = "high"
    strings:
        $rtf_hdr   = "{\\rtf" nocase
        $objdata   = "\\objdata" nocase
        $ole2link  = "4f4c45324c696e6b" nocase   // hex-encoded "OLE2Link"
        $hta_ascii = "687461" nocase             // hex-encoded "hta"
        $http_hex  = "6800740074007000" nocase   // UTF-16LE hex "http"
    condition:
        $rtf_hdr at 0 and $objdata and $ole2link and ($hta_ascii or $http_hex)
}
```

On Windows endpoints, pair static detection with Microsoft Defender **Attack Surface Reduction (ASR)** rule `D4F940AB-401B-4EFC-AADC-AD5F3C50688A` (*Block all Office applications from creating child processes*) and alert in Sysmon Event ID 1 whenever `winword.exe` spawns `mshta.exe`, `powershell.exe`, or `cmd.exe`. Verify the ASR policy is active in `Block` mode (value `1`, not audit-only `2`) with PowerShell (`Get-MpPreference | Select-Object -ExpandProperty AttackSurfaceReductionRules_Ids`). For YARA tuning in mail gateways, requiring both `OLE2Link` and a URL/HTA indicator avoids false positives on legitimate legacy RTFs carrying benign `\objdata` equations or embedded charts. Even if an unpatched parser or social-engineered user opens a rogue attachment, blocking child-process execution stops the stager cold.

---

## Production Defense-in-Depth

- **Quarantine by magic bytes, not just extension:** Block inbound `{\rtf` payloads (including `.doc`-renamed RTFs) and `.hta` attachments at the Secure Email Gateway, or sanitize vendor documents through headless Content Disarm & Reconstruction (CDR) into PDF/A.
- **Lock down Office OLE execution:** Enforce ASR child-process blocking, keep Office patched against `CVE-2017-0199` and Equation Editor `CVE-2017-11882`, and disable automatic OLE link updates (`DontUpdateLinks` via Group Policy) so embedded external monikers never resolve silently on document open.
- **Continuously prune AD ACL graphs:** Strip stale `WriteOwner`, `WriteDacl`, and `GenericAll` delegations from user and service objects, audit `Backup_Admins` and `SeBackupPrivilege` user-rights assignments closely, and track BloodHound ACL diffs alongside `Event ID 5136`/`4670` alerts as part of regular identity reviews.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)
