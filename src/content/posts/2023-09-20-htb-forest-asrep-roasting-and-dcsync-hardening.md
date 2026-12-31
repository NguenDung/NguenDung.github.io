---
title: "HTB — Forest: Detecting AS-REP Roasting & Protecting AD Replication ACLs"
description: "Enforcing Kerberos pre-authentication and auditing Exchange/WriteDACL rights — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-09-29"
slug: "htb-forest-asrep-roasting-and-dcsync-hardening"
category: "Linux"
series: "hackthebox"
seriesOrder: 17
difficulty: "Intermediate"
tags: ["hackthebox", "active-directory", "windows-logs", "blue-team"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 4
---

Konbanwa, defenders! **SuiiKawaii** here — ready to shine a spotlight on one of Active Directory's sharpest identity escalation chains. 🌟 In **HTB — Forest**, a single service account without Kerberos pre-authentication pairs with legacy Exchange group permissions to hand over full domain replication rights (`DCSync`), all audit-verifiable straight from a Linux analyst workstation.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## Engagement Context & AD Trust Boundaries

HTB Forest (`htb.local`, DC `FOREST.htb.local`) models a realistic hybrid enterprise scenario where an on-premises Exchange deployment left broad directory permissions intact, and an older service account (`svc-alfresco`) had `UF_DONT_REQUIRE_PREAUTH` enabled.

From a blue-team perspective, the breach path crosses two distinct trust boundaries:

1. **Unauthenticated Network → Domain User:** Any host able to reach TCP/UDP `88` (KDC) and LDAP/RPC (`389`/`445`) can enumerate domain accounts and request an AS-REP encrypted with the target's password hash if pre-authentication is disabled.
2. **Exchange-Delegated Principal → Tier 0 (`DCSync`):** Membership in nested groups (`Account Operators` → `Exchange Windows Permissions`) grants `WriteDacl` directly on the domain root object (`DC=htb,DC=local`), letting a compromised user grant themselves `DS-Replication-Get-Changes` and `DS-Replication-Get-Changes-All`.

---

## Phase 1: Auditing Kerberos Pre-Authentication Gaps

Normally, Kerberos AS-REQ requires the client to encrypt a timestamp with its NT hash (`PA-ENC-TIMESTAMP`) before the KDC issues an encrypted TGT. When `userAccountControl` includes bit `0x400000` (`DONT_REQ_PREAUTH`), the KDC skips that challenge and returns an `AS-REP` whose `enc-part` is encrypted directly with the user's long-term key—ready for offline cracking.

From a Linux audit host, you can inventory vulnerable principals cleanly without sending noisy brute-force traffic, either via authenticated LDAP bitmask filtering or unauthenticated pre-auth verification:

```bash
# 1. Authenticated LDAP audit for DONT_REQ_PREAUTH (bit 0x400000 = 4194304)
ldapsearch -x -H ldap://10.10.10.161 -D "auditor@htb.local" -W \
  -b "DC=htb,DC=local" \
  "(&(objectClass=user)(userAccountControl:1.2.840.113556.1.4.803:=4194304))" \
  sAMAccountName userAccountControl servicePrincipalName

# 2. Lab verification using Impacket GetNPUsers (unauthenticated check)
impacket-GetNPUsers htb.local/ -usersfile domain_users.txt -no-pass -dc-ip 10.10.10.161
```

In a vulnerable environment, `GetNPUsers` flags `svc-alfresco` immediately while rejecting properly hardened accounts with `KDC_ERR_PREAUTH_REQUIRED`:

```text
[-] User sebastien does not have UF_DONT_REQUIRE_PREAUTH set
[-] User lucinda does not have UF_DONT_REQUIRE_PREAUTH set
$krb5asrep$23$svc-alfresco@HTB.LOCAL:83a1...redacted_lab_hash...
```

> [!WARNING]
> Even when pre-authentication is left disabled for a legacy appliance, RC4-HMAC (`etype 23`) makes offline cracking orders of magnitude faster than AES-256 (`etype 18`). Always inspect `msDS-SupportedEncryptionTypes` alongside `userAccountControl`.

---

## Phase 2: Tracing Exchange Permissions to DCSync

Once an attacker lands in `svc-alfresco`, BloodHound reveals the structural flaw: `svc-alfresco` sits inside `Service Accounts` → `Privileged IT Accounts` → `Account Operators`, which can add members to `Exchange Windows Permissions`. That group holds **`WriteDacl`** on `DC=htb,DC=local`.

With `WriteDacl` on the domain naming context, any member can append two extended-right ACEs for themselves:

- `1131f6aa-9c07-11d1-f79f-00c04fc2dcd2` (`DS-Replication-Get-Changes`)
- `1131f6ad-9c07-11d1-f79f-00c04fc2dcd2` (`DS-Replication-Get-Changes-All`)

Audit the domain root ACL directly on the DC with PowerShell to surface any non-Domain-Controller principal holding `WriteDacl` or replication rights:

```powershell
Import-Module ActiveDirectory
$DomainDN = (Get-ADDomain).DistinguishedName
$Acl = Get-Acl "AD:$DomainDN"

$Acl.Access | Where-Object {
    ($_.ActiveDirectoryRights -match "WriteDacl|GenericAll|GenericWrite") -or
    ($_.ObjectType -in @(
        [guid]"1131f6aa-9c07-11d1-f79f-00c04fc2dcd2",
        [guid]"1131f6ad-9c07-11d1-f79f-00c04fc2dcd2"
    ))
} | Select-Object IdentityReference, ActiveDirectoryRights, AccessControlType, ObjectType |
  Format-Table -AutoSize
```

---

## Detection Engineering: Windows Event Logs & Sigma

Both stages leave sharp, low-noise telemetry when Advanced Audit Policy (`Audit Kerberos Authentication Service` and `Audit Directory Service Access`) is enabled.

Look for **Event ID 4768** with `PreAuthType: 0` (no pre-auth) paired with `TicketEncryptionType: 0x17` (RC4 downgrade), followed by **Event ID 5136** (ACL modification on `DC=htb,DC=local`) and **Event ID 4662** where a non-DC subject requests replication GUIDs:

```yaml
title: Unauthorized AD Replication Rights Query (DCSync Indicator)
id: 6d4e2c1a-7b8e-4a91-9e12-55a18d77f103
status: stable
description: Detects Event 4662 directory replication access by accounts other than Domain Controllers.
logsource:
  product: windows
  service: security
detection:
  selection:
    EventID: 4662
    AccessMask: '0x100'
    Properties|contains:
      - '1131f6aa-9c07-11d1-f79f-00c04fc2dcd2'
      - '1131f6ad-9c07-11d1-f79f-00c04fc2dcd2'
  filter_dc_accounts:
    SubjectUserName|endswith: '$'
  condition: selection and not filter_dc_accounts
level: critical
tags:
  - attack.credential_access
  - attack.t1003.006
```

*(Note: in production, refine `filter_dc_accounts` against an explicit lookup list of DC machine accounts rather than any trailing `$`, since compromised machine accounts or MSOL sync accounts may otherwise evade simple suffix filters.)*

---

## Remediation & AD ACL Hardening Checklist

1. **Re-enable Kerberos pre-authentication globally:** Clear `DoesNotRequirePreAuth` across every user object (`Set-ADAccountControl -Identity <user> -DoesNotRequirePreAuth $false`) and rotate passwords for any account that ever lacked it.
2. **Enforce AES-128/AES-256 Kerberos:** Disable RC4 (`0x17`) on service accounts and configure `msDS-SupportedEncryptionTypes` to `24` (`AES128 | AES256`).
3. **Prune `Exchange Windows Permissions` & `Account Operators`:** Review whether Exchange still requires domain-wide `WriteDacl`; if Exchange was migrated or decommissioned, remove its `WriteDacl` ACE from the domain root and empty `Account Operators`.
4. **Protect Tier 0 with `AdminSDHolder` & BloodHound CI checks:** Run scheduled BloodHound / PingCastle / Purple Knight ACL audits so unintended `WriteDacl` or `GenericAll` paths are caught before an attacker maps them.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
