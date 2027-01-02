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
readingTime: 5
---

Legacy Exchange deployments leave behind one of Active Directory's quietest structural time bombs: an Access Control Entry granting `Exchange Windows Permissions` **`WriteDacl`** directly on the domain root object (`DC=htb,DC=local`). Years after mail services are refactored or retired, that single ACE often stays intact—and in **HTB — Forest** (`htb.local`), pairing it with one legacy service account missing Kerberos pre-authentication hands over full domain replication rights (`DCSync`) without triggering a single software exploit.

![Suisei Intro](/assets/images/maze/suipad.gif)

---

## The Trust Boundary Map: From Port 88 to Domain Replication

From an incident-response and architecture standpoint, Forest's compromise path crosses two distinct trust boundaries—first from an unauthenticated network segment into a service user, then from nested IT delegation to Tier 0:

```text
[Unauthenticated Host] ──TCP 88 (AS-REQ, no pre-auth)──▶ [KDC: FOREST.htb.local]
                                                                 │
                                           AS-REP (etype 23) ────┘
                                                  │
                                                  ▼
   svc-alfresco ──▶ Service Accounts ──▶ Privileged IT Accounts ──▶ Account Operators
                                                                           │
                                                                 AddMember │
                                                                           ▼
   [DCSync: DRSGetNCChanges] ◀── WriteDacl on DC=htb,DC=local ◀── Exchange Windows Permissions
```

Nothing here relies on a kernel bug or unpatched service. Both steps are valid Kerberos and Active Directory behaviors combined across poorly scoped defaults.

---

## AS-REQ / AS-REP Mechanics & Why `userAccountControl` Bit `0x400000` Matters

Under standard Kerberos authentication, a client proving identity sends a `KRB_AS_REQ` containing a `PA-ENC-TIMESTAMP` pre-authentication block encrypted with the user's long-term key (derived from their NT hash or AES password keys). The Key Distribution Center (KDC) decrypts that timestamp, verifies clock skew, and only then returns a `KRB_AS_REP` containing the encrypted TGT.

When an administrator checks "Do not require Kerberos preauthentication" (`UF_DONT_REQUIRE_PREAUTH`, bitmask `0x400000` / `4194304` in `userAccountControl`), the KDC skips identity verification entirely. Any client on TCP/UDP port `88` can request an `AS-REP` for that account and receive cipher material encrypted with the account's password key—ready for offline cracking with zero further interaction with the DC.

From a Linux audit workstation, security teams can inventory vulnerable accounts cleanly either with an authenticated LDAP bitmask filter or an unauthenticated pre-auth check:

```bash
# 1. Authenticated LDAP audit for DONT_REQ_PREAUTH (LDAP_MATCHING_RULE_BIT_AND = 1.2.840.113556.1.4.803)
ldapsearch -x -H ldap://10.10.10.161 -D "auditor@htb.local" -W \
  -b "DC=htb,DC=local" \
  "(&(objectClass=user)(userAccountControl:1.2.840.113556.1.4.803:=4194304))" \
  sAMAccountName userAccountControl msDS-SupportedEncryptionTypes

# 2. Lab verification using Impacket GetNPUsers (unauthenticated check)
impacket-GetNPUsers htb.local/ -usersfile domain_users.txt -no-pass -dc-ip 10.10.10.161
```

In Forest, `GetNPUsers` immediately surfaces `svc-alfresco` while properly configured accounts reject the unauthenticated request with `KDC_ERR_PREAUTH_REQUIRED`:

```text
[-] User sebastien does not have UF_DONT_REQUIRE_PREAUTH set
[-] User lucinda does not have UF_DONT_REQUIRE_PREAUTH set
$krb5asrep$23$svc-alfresco@HTB.LOCAL:83a1...redacted_lab_hash...
```

> [!WARNING]
> Notice the `$23$` prefix in the `AS-REP` blob: **RC4-HMAC (`etype 23`)**. In Kerberos `KDC-REQ-BODY`, the client proposes an ordered list of supported encryption types; if RC4 is not explicitly disabled on the account and KDC, an attacker can omit AES (`etype 18` / `17`) from the request and force an RC4-HMAC response. Because RC4 keys derive straight from the unsalted MD4 NT hash—unlike AES-256's 4,096-iteration PBKDF2-HMAC-SHA1 key derivation—offline GPU cracking runs orders of magnitude faster (`hashcat -m 18200` vs `-m 19700`). Always audit `msDS-SupportedEncryptionTypes` alongside `userAccountControl`.

---

## How Nested Group Delegation Turns `WriteDacl` into `DCSync`

Once inside `svc-alfresco`, standard group checks miss why the account is dangerous. `svc-alfresco` sits inside `Service Accounts` -> `Privileged IT Accounts` -> `Account Operators`. Built-in `Account Operators` cannot modify Domain Admins directly, **but** it can add members to non-protected groups—including `Exchange Windows Permissions`.

In Exchange "Shared Permissions" installations, `Exchange Windows Permissions` holds **`WriteDacl`** on `DC=htb,DC=local`. With `WriteDacl` on the domain naming context, any member can modify the domain's discretionary ACL and append two extended-right ACEs for themselves:

- `1131f6aa-9c07-11d1-f79f-00c04fc2dcd2` (`DS-Replication-Get-Changes`)
- `1131f6ad-9c07-11d1-f79f-00c04fc2dcd2` (`DS-Replication-Get-Changes-All`)

Once granted, the attacker impersonates a Domain Controller using the **MS-DRSR** (`IDL_DRSGetNCChanges`) RPC interface to pull every password hash—including `krbtgt`—straight from `ntds.dit` over TCP `135` / dynamic RPC ports. Notice that both GUIDs together (`Get-Changes` for directory replication initiation and `Get-Changes-All` for confidential attributes like `unicodePwd` and `lmPwdHistory`) are what turn a standard user into a full credential dumper, without ever joining `Domain Admins` or touching LSASS on the DC.

Two subtle defensive failure modes hide right here. First, **Active Directory's `AdminSDHolder` (`SDProp`) background task only resets ACLs every 60 minutes on *protected* groups (`Domain Admins`, `Enterprise Admins`, `Account Operators` members)**. It does **not** strip rogue ACEs from the domain root object (`DC=htb,DC=local`), nor does it monitor `Exchange Windows Permissions`. Second, simply removing a compromised user from `Account Operators` after an incident does **not** undo any replication ACEs they already wrote onto `DC=htb,DC=local` using `WriteDacl`. Always audit the domain root's `nTSecurityDescriptor` directly with PowerShell:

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

## Telemetry Engineering: Catching Pre-Auth Anomalies and Replication Abuse

With Windows Advanced Audit Policy enabled (`Audit Kerberos Authentication Service` and `Audit Directory Service Access`), every link in Forest's escalation leaves crisp, high-signal events:

1. **AS-REP Roasting (`Event ID 4768`):** Alert whenever a TGT is issued with `PreAuthType: 0` paired with `TicketEncryptionType: 0x17` (RC4 downgrade).
2. **Domain Root DACL Tampering (`Event ID 5136`):** Alert immediately on any `nTSecurityDescriptor` modification targeting the domain root DN (`DC=htb,DC=local`).
3. **Unauthorized `DCSync` (`Event ID 4662`):** Monitor directory service replication extended-right queries from non-DC principals:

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

*(Production edge case: never rely solely on `SubjectUserName|endswith: '$'` in live SOC rules. Compromised workstation accounts or Entra ID Connect `MSOL_*` sync accounts also end in `$` or legitimately hold replication rights—replace the wildcard suffix filter with an explicit allowlist of your Domain Controller machine accounts and verified directory-sync identities.)*

---

## Domain Hardening & Verification

- **Enforce Kerberos pre-authentication globally:** Clear `DoesNotRequirePreAuth` across every user object (`Set-ADAccountControl -Identity <user> -DoesNotRequirePreAuth $false`) and rotate passwords immediately for any account that ever had it disabled.
- **Deprecate RC4-HMAC (`0x17`):** Set `msDS-SupportedEncryptionTypes` to `24` (`0x18` = `AES128 | AES256`) on service accounts and domain controllers.
- **Remove legacy Exchange `WriteDacl` and empty `Account Operators`:** If Exchange is decommissioned—or migrated to RBAC Split Permissions—revoke `Exchange Windows Permissions`' `WriteDacl` ACE on the domain root and migrate delegated helpdesk workflows away from `Account Operators`.
- **Schedule graph-based ACL audits:** Run periodic BloodHound or PingCastle sweeps and diff high-value ACL paths in CI/change management so unintended `WriteDacl` or `GenericAll` edges are caught before they connect to Tier 0. Also keep `Audit Directory Service Changes` (`5136`) and `Audit Kerberos Authentication Service` (`4768`) routed to an immutable SIEM index so short-lived ACL backdoors cannot be created and deleted between weekly scans.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
