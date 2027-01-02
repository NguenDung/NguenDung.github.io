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
readingTime: 4
---

Good evening, investigators! **SuiiKawaii** here with a deep-dive forensic and Active Directory graph review. 🔍✨ **HTB — Reel** (`HTB.LOCAL`) is a gold-standard advanced lab because it mirrors how real corporate intrusions happen: an innocent-looking Rich Text Format (`.rtf`) attachment crosses the email boundary, lands a user foothold, and chained AD object permissions (`WriteOwner`, `WriteDacl`, `Backup_Admins`) silently turn that foothold into domain dominance.

![Suisei Intro](/assets/images/bandit/suipad.gif)

---

## Forensic Scope & Kill-Chain Overview

HTB Reel exposes two distinct failure domains that blue teams must inspect together:

1. **Ingress / Document Forensics:** An internal mailbox accepts `.rtf` attachments processed automatically or opened by a user (`nico`), triggering an embedded OLE2 object (`CVE-2017-0199` / URL moniker HTA execution) that reaches back over HTTP to fetch a remote payload.
2. **Directory Graph Hygiene:** Inside Active Directory, over-delegated ACLs create a multi-hop privilege escalation path: `nico` holds `WriteOwner` over `tom`, `tom` belongs to (or holds rights over) `Backup_Admins`, and a backup/service path grants `WriteDacl` toward Domain Admins.

---

## Static Inspection of Malicious RTF & OLE2 Containers

Never open a suspicious `.rtf` sample in a live office suite. Rich Text Format is plain ASCII containing nested control words (`\object`, `\objautlink`, `\objdata`) with hex-encoded OLE1/OLE2 binary streams. You can dissect the entire payload safely from an isolated Linux forensic VM using `oletools` (`rtfobj`) and hash verification:

```bash
# Preserve chain of custody before parsing
sha256sum suspect_invoice.rtf > suspect_invoice.sha256

# Inspect embedded OLE objects inside the RTF without executing anything
rtfobj -s all -d ./extracted_ole suspect_invoice.rtf

# Extract printable ASCII/UTF-16 strings from dumped OLE stream to reveal C2/HTA URLs
strings -el ./extracted_ole/suspect_invoice.rtf_object_000018B2.raw
strings -a  ./extracted_ole/suspect_invoice.rtf_object_000018B2.raw | grep -Ei "http|mshta|htafile"
```

A classic `CVE-2017-0199` RTF lure reveals an `OLE2Link` / `htafile` CLSID (`EAB22AC1-30C1-11CF-A7EB-0000C05BAE0B` or URL moniker) inside `rtfobj`'s output:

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

Notice that `rtfobj` immediately highlights both the `OLE2Link` class name and the embedded external URI (`stager.hta`)—zero sandboxing or dynamic detonation required for initial triage.

---

## Tracing Lateral ACL Paths in BloodHound

Once the phishing payload gives an adversary `nico`'s session, the battle shifts to Active Directory Access Control Lists. Standard `Get-ADGroupMember` checks miss ACL-based escalation entirely because `nico` is **not** a member of `Backup_Admins` or `Domain Admins`—the access lives inside discretionary ACLs (DACLs).

In BloodHound (Neo4j), blue teams should routinely query for non-privileged principals holding ownership or ACL-modification rights (`WriteOwner`, `WriteDacl`, `GenericAll`, `GenericWrite`) on paths to `Tier 0`:

```cypher
// Find shortest non-group-membership ACL paths to high-value AD targets
MATCH p = shortestPath(
  (u:User)-[:WriteOwner|WriteDacl|GenericAll|GenericWrite|AddMember*1..6]->(t:Group {highvalue:true})
)
WHERE NOT u.name STARTS WITH "KRBTGT"
RETURN p LIMIT 25
```

When `WriteOwner` appears (as `nico -> tom`), the attacker takes ownership of `tom`, grants themselves `GenericAll` (`WriteDacl`), resets `tom`'s password or adds a targeted Kerberoasting SPN, and pivots onward.

Verify and clean up dangerous non-default ACEs directly on the Domain Controller via PowerShell:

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

## Email Gateway & Endpoint Detection Rules

At the mail perimeter, blocking `.rtf` attachments outright—or stripping `\object` / `\objdata` OLE embeddings—eliminates the entire `CVE-2017-0199` / Equation Editor (`CVE-2017-11882`) family. For SOC hunting across archives and endpoints, deploy a targeted YARA rule matching RTF documents with embedded `OLE2Link` or `HTA` monikers:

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

Pair this static signature with Attack Surface Reduction (ASR) rules blocking Office applications from creating child processes (`D4F940AB-401B-4EFC-AADC-AD5F3C50688A`) so `winword.exe` can never spawn `mshta.exe`, `powershell.exe`, or `cmd.exe`.

---

## Defensive Remediation

- **Quarantine legacy document formats:** Block inbound `.rtf`, `.docm`, and `.hta` attachments at the Secure Email Gateway; convert legitimate vendor RTFs to PDF/A in a headless CDR (Content Disarm & Reconstruction) pipeline.
- **Enforce ASR & Protected View:** Enable Microsoft Defender ASR rules preventing Office child process creation and disable automatic OLE link updates.
- **Continuously prune AD ACLs:** Remove stale `WriteOwner` / `WriteDacl` delegations on user and service accounts, verify `AdminSDHolder` (`SDProp`) protects privileged groups every 60 minutes, and store BloodHound baselines in CI/CD security reviews.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)
