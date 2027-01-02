---
title: "Kerberos Delegation Security: Unconstrained, Constrained & RBCD Hardening"
description: "Auditing Active Directory SPNs, Protected Users group membership, delegation flags, and Event ID 4769 anomalies to neutralize Kerberos ticket abuse."
pubDate: "2026-07-10"
slug: "active-directory-kerberos-delegation-defense-guide"
category: "Playbooks"
difficulty: "Advanced"
tags: ["playbook","active-directory","windows-logs","blue-team","threat-hunting"]
featured: false
comments: true
readingTime: 7
---

In Active Directory incident response, full domain compromise rarely needs a zero-day on the Domain Controller. More often, it takes a single forgotten 2016 application server (`APP-LEGACY`) still carrying `TRUSTED_FOR_DELEGATION`, or a helpdesk ACL granting `GenericWrite` on a Tier-1 file server while `ms-DS-MachineAccountQuota` sits at its default value of `10`. One coerced authentication or `S4U2Self` + `S4U2Proxy` exchange later, a low-privilege domain user holds a valid service ticket as Domain Admin.

Defending **Kerberos Delegation** starts with understanding exactly what the Key Distribution Center (KDC) checks—and where `Unconstrained`, `Constrained (KCD)`, and `Resource-Based Constrained Delegation (RBCD)` differ on the wire.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Wire Mechanics of the Three Delegation Modes

Kerberos delegation lets a middle-tier service act on behalf of a client when talking to a downstream backend (such as an IIS front-end querying SQL Server). Each mode shifts *who* authorizes impersonation and *which* tickets traverse the network:

```text
1. Unconstrained (UAC 0x80000):
   Client ──[KRB_AP_REQ + KRB-CRED (forwardable TGT)]──► APP-LEGACY (LSASS caches TGT)
                                                               │
                                                               ▼ TGS_REQ to ANY SPN

2. Constrained + Protocol Transition (UAC 0x1000000 + msDS-AllowedToDelegateTo):
   svc_portal ──[S4U2Self (PA-FOR-USER)]──► KDC ──[S4U2Proxy (additional-tickets)]──► Allowed SPN

3. RBCD (Target's msDS-AllowedToActOnBehalfOfOtherIdentity):
   EVILPC$ ──[S4U2Self]──► KDC ──[S4U2Proxy]──► Target Server (checks target's own SD)
```

Let's unpack the exact flags and Active Directory attributes behind each path:

- **Unconstrained Delegation (`TRUSTED_FOR_DELEGATION`, UAC `0x80000`):** When a client requests a `TGS` for an unconstrained host, the KDC sets `OK_AS_DELEGATE` (`0x00040000`) on the service ticket. The client then places a **forwardable TGT** inside the `KRB_AP_REQ` authenticator (`KRB-CRED` structure). That server's LSASS caches the raw TGT in memory and can request service tickets for *any* SPN in the domain—or even across trusts if TGT delegation is enabled.
- **Constrained Delegation (`msDS-AllowedToDelegateTo`):** Constrains the middle-tier account so it may only invoke **S4U2Proxy** (`CNAME-IN-ADDL-TKT` flag) toward the specific SPNs listed in `msDS-AllowedToDelegateTo`. By default, `S4U2Proxy` requires a forwardable user service ticket as evidence (`additional-tickets`). If the account *also* carries **Protocol Transition** (`TRUSTED_TO_AUTH_FOR_DELEGATION`, UAC `0x1000000`), it can first call **S4U2Self** (`PA-FOR-USER`) to obtain a forwardable ticket for any non-protected user without that user ever authenticating via Kerberos.
- **Resource-Based Constrained Delegation (`msDS-AllowedToActOnBehalfOfOtherIdentity`):** Added in Windows Server 2012, RBCD flips the policy onto the **target resource object** instead of the calling service. Any principal holding an SPN whose SID appears in the target's `msDS-AllowedToActOnBehalfOfOtherIdentity` security descriptor can run `S4U2Self` + `S4U2Proxy` against that target—even if the calling account does **not** hold `TRUSTED_TO_AUTH_FOR_DELEGATION`.

---

## Subtle Escalation Traps & Edge Cases

Four configuration mistakes turn routine delegation into Tier-0 compromise paths:

1. **Unconstrained Delegation outside Domain Controllers & cross-forest exposure:** Domain Controllers legitimately require `TRUSTED_FOR_DELEGATION`. Leaving it enabled on a member server means an attacker who gains local admin on that box can coerce a DC machine account (via PrinterBug / PetitPotam / EFSRPC) to authenticate over SMB/HTTP, harvest the DC's TGT from LSASS, and run DCSync (`DS-Replication-Get-Changes-All`). Keep an eye on trust boundaries too: modern Windows Server builds disable TGT delegation across external and forest trusts by default, so verify `EnableTGTDelegation` is never turned on via `netdom trust` unless strictly justified.
2. **Protocol Transition + exposed service accounts (and why gMSAs matter):** If `svc_portal` has `TRUSTED_TO_AUTH_FOR_DELEGATION` and targets `cifs/files01.corp.local`, anyone who compromises `svc_portal` (via Kerberoasting or weak credential hygiene) can impersonate any user not marked sensitive—plus watch SPN equivalence: an account granted `cifs/files01` is trusted for the host's file shares, which often grants administrative write access. Migrating static service accounts onto **Group Managed Service Accounts (gMSAs)**—with 120-byte random passwords rotated automatically every 30 days—neutralizes offline Kerberoasting against delegation principals.
3. **Computer-object write ACLs + `ms-DS-MachineAccountQuota` + Shadow Credentials:** By default, any authenticated domain user can join up to 10 computer accounts (`ms-DS-MachineAccountQuota = 10`), and every new computer gets `HOST/<name>` SPNs automatically. Combine that with `GenericWrite`, `WriteProperty`, or `WriteDACL` on a target server object and an attacker writes their newly created computer's SID into `msDS-AllowedToActOnBehalfOfOtherIdentity`, then `S4U2Self` + `S4U2Proxy`s as a Domain Admin to `cifs/<target>`. Note two critical nuances: first, setting `ms-DS-MachineAccountQuota = 0` alone does **not** block RBCD if an attacker already controls an existing workstation/service account with an SPN (or has `CreateChild` on an OU); second, standard RBCD requires the *calling* principal to have an SPN so the KDC accepts `S4U2Self`, whereas an attacker with write rights to `msDS-KeyCredentialLink` (Shadow Credentials) can authenticate via PKINIT, obtain a TGT for an existing SPN-bearing account without knowing its password, and still complete the RBCD chain.
4. **Missing `Protected Users` or `NOT_DELEGATED`:** Standard `S4U2Self` returns a **non-forwardable** ticket when the target user belongs to `Protected Users` or has `Account is sensitive and cannot be delegated` (`UAC 0x100000`), causing the subsequent `S4U2Proxy` step to fail at the KDC. Membership in `Protected Users` goes further: the KDC refuses to issue `RC4` or `DES` session keys, disables unconstrained TGT forwarding, caps TGT lifetimes at four hours without renewal, and blocks NTLM/CredSSP fallback on modern Windows hosts. Forgetting these controls on Tier-0 and Tier-1 admin accounts leaves every delegation chain open to impersonating them.

On the wire, you can distinguish a normal service ticket request from an `S4U2Proxy` hop inside packet captures (`tshark -Y kerberos`) by inspecting `TicketOptions` and `additional-tickets`: `S4U2Proxy` sets `cname-in-addl-tkt` (`0x00020000` in Kerberos flags) alongside `forwardable` (`0x40000000`) and embeds the user's `S4U2Self` ticket inside the `TGS-REQ` body before the KDC issues the final downstream ticket.

---

## Auditing Delegation & RBCD Descriptors in PowerShell

Run the following read-only Active Directory audit from an administrative workstation to inventory every unconstrained host, KCD/Protocol-Transition account, RBCD security descriptor, and dangerous computer-object ACL:

```powershell
# 1. Non-Domain Controller computers configured for Unconstrained Delegation
Get-ADComputer -Filter {TrustedForDelegation -eq $true -and PrimaryGroupID -ne 516} `
  -Properties DNSHostName, OperatingSystem |
  Select-Object Name, DNSHostName, OperatingSystem

# 2. Accounts with Constrained Delegation or Protocol Transition (S4U2Self)
Get-ADObject -LDAPFilter "(msDS-AllowedToDelegateTo=*)" `
  -Properties sAMAccountName, userAccountControl, msDS-AllowedToDelegateTo |
  ForEach-Object {
    [PSCustomObject]@{
      Account            = $_.sAMAccountName
      ProtocolTransition = [bool]($_.userAccountControl -band 0x1000000)
      AllowedTargets     = ($_.'msDS-AllowedToDelegateTo' -join "; ")
    }
  }

# 3. Objects with RBCD configured — decode the raw Security Descriptor to see WHO can delegate
Get-ADObject -LDAPFilter "(msDS-AllowedToActOnBehalfOfOtherIdentity=*)" `
  -Properties Name, ObjectClass, 'msDS-AllowedToActOnBehalfOfOtherIdentity' |
  ForEach-Object {
    $sd = $_.'msDS-AllowedToActOnBehalfOfOtherIdentity'
    $principals = $sd.Access | ForEach-Object { $_.IdentityReference.Value }
    [PSCustomObject]@{
      TargetObject      = $_.Name
      Class             = $_.ObjectClass
      AllowedPrincipals = ($principals -join "; ")
    }
  }

# 4. Check domain MachineAccountQuota and verify Tier-0 accounts in Protected Users
(Get-ADDomain).DistinguishedName | ForEach-Object {
  Get-ADObject -Identity $_ -Properties 'ms-DS-MachineAccountQuota'
} | Select-Object 'ms-DS-MachineAccountQuota'

Get-ADGroupMember -Identity "Protected Users" | Select-Object SamAccountName, ObjectClass
```

Example output from a lab audit flags an exposed legacy server, a web service running Protocol Transition, and the default machine-account quota:

```text
Name        DNSHostName              OperatingSystem
----        -----------              ---------------
APP-LEGACY  app-legacy.corp.local    Windows Server 2019 Standard

Account     ProtocolTransition AllowedTargets
-------     ------------------ --------------
svc_portal                True cifs/files01.corp.local; HTTP/api01.corp.local

TargetObject Class    AllowedPrincipals
------------ -----    -----------------
SQL-PROD01   computer CORP\WEB-PROXY01$

ms-DS-MachineAccountQuota
-------------------------
                       10
```

To catch latent RBCD exposure before an attacker exploits it, also audit non-Tier-0 principals holding `GenericAll`, `GenericWrite`, `WriteDacl`, or `WriteProperty` (specifically against `msDS-AllowedToActOnBehalfOfOtherIdentity`, GUID `3f78c3e5-f79a-46bd-a0b8-9d18116ddc79`) on computer objects in BloodHound or PowerView.

---

## Blue-Team Telemetry & Event Correlation

Because legitimate applications use KCD and RBCD every day, single-event alerting produces heavy noise. Correlate three Windows Security events on Domain Controllers instead—and remember that Event ID `4769` logs the *delegated target service* alongside `TransitedServices` so you can trace multi-hop ticket chains back to the originating computer account:

- **Event ID 4741 (Computer Account Created):** Baseline unexpected machine-account joins by non-provisioning users.
- **Event ID 5136 (Directory Service Object Modified):** Alert immediately when `AttributeLDAPDisplayName` equals `msDS-AllowedToActOnBehalfOfOtherIdentity`, `msDS-AllowedToDelegateTo`, or `msDS-KeyCredentialLink` outside approved change windows. One critical logging prerequisite: `5136` will **not** fire unless both *Audit Directory Service Changes* is enabled in Domain Controller Policy *and* a System Access Control List (SACL) on your computer OUs explicitly audits `Write Property` for `Everyone` on those attributes. Without that SACL, RBCD modifications happen silently.
- **Event ID 4769 (Kerberos Service Ticket Requested):** During `S4U2Proxy`, the KDC populates the `TransitedServices` field (for example, listing the middle-tier service) and logs the target SPN. Watch for `TransitedServices != "-"` paired with newly created `*$@*` accounts, Tier-0 target users (`TargetUserName`), or RC4 encryption downgrades (`TicketEncryptionType: 0x17`) when your environment enforces AES.

```text
# Splunk SPL hunt correlating RBCD attribute writes (5136) and suspicious S4U2Proxy / RC4 4769 tickets
(index=wineventlog EventCode=5136
  AttributeLDAPDisplayName IN ("msDS-AllowedToActOnBehalfOfOtherIdentity", "msDS-AllowedToDelegateTo"))
OR
(index=wineventlog EventCode=4769
  (TransitedServices!="-" OR TicketEncryptionType=0x17)
  Service_Name!="*$" Target_User_Name="*$@*")
| table _time, ComputerName, EventCode, SubjectUserName, Target_User_Name, Service_Name, TransitedServices, TicketEncryptionType, AttributeValue
```

---

## Hardening Blueprint

- **Protect Tier-0 & Tier-1 identities:** Add all Domain Admins, Enterprise Admins, and infrastructure admins to `Protected Users` (forcing AES-only Kerberos, shorter TGT lifetimes, and disabling delegation). For legacy service accounts that cannot handle `Protected Users` constraints, set `Account is sensitive and cannot be delegated` (`NOT_DELEGATED`).
- **Eradicate non-DC Unconstrained Delegation:** Migrate remaining hosts off `TRUSTED_FOR_DELEGATION` onto tightly scoped Constrained Delegation or RBCD without Protocol Transition, and verify with `netdom trust` that `EnableTGTDelegation` remains disabled across every external and forest trust.
- **Zero out `ms-DS-MachineAccountQuota` and rotate service credentials:** Set `ms-DS-MachineAccountQuota` to `0` at the domain root, delegate workstation joins exclusively to an IT provisioning group, and migrate static delegation service accounts (`svc_*`) to **Group Managed Service Accounts (gMSAs)** so Kerberoasting stops yielding crackable RC4/AES secrets.
- **Audit computer-object ACLs continuously:** Remove stray `GenericWrite`, `WriteProperty`, and `WriteDACL` rights over server objects and enable Directory Service Change SACLs on Tier-0/1 OUs so any RBCD modification fires an immediate high-severity alert.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/krypton/sui.gif)
