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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 💙✨ In this defensive playbook we examine **Kerberos Delegation Security** across Active Directory environments: how Unconstrained Delegation, Constrained Delegation (KCD), and Resource-Based Constrained Delegation (RBCD) behave under the hood, how attackers pivot through them, and how to audit, monitor, and lock down every delegation path.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Architecture & Threat Model

Kerberos delegation exists so a middle-tier service (such as an IIS web server or SQL reporting front-end) can authenticate to a downstream backend service on behalf of a connecting user. Every delegation mode alters *which* entity controls impersonation scope:

- **Unconstrained Delegation (`TRUSTED_FOR_DELEGATION`, UAC `0x80000`):** When a client requests a service ticket for an unconstrained host, the KDC embeds the client's **forwardable TGT** inside the `KRB_AP_REQ` authenticator (`KRB-CRED`). That host caches the user's TGT in LSASS memory and can request service tickets to *any* SPN across the domain or forest.
- **Constrained Delegation (`msDS-AllowedToDelegateTo`):** Restricts the middle-tier account so it may only use **S4U2Proxy** to obtain tickets for explicitly listed target SPNs. When paired with **Protocol Transition** (`TRUSTED_TO_AUTH_FOR_DELEGATION`, UAC `0x1000000`), the service can also invoke **S4U2Self** to impersonate a user *without* first receiving a Kerberos ticket from that user (for example, after form-based or certificate auth).
- **Resource-Based Constrained Delegation (`msDS-AllowedToActOnBehalfOfOtherIdentity`):** Introduced in Windows Server 2012, RBCD moves trust policy onto the **target resource object** rather than the calling service. Any principal listed in the target's `msDS-AllowedToActOnBehalfOfOtherIdentity` security descriptor can execute S4U2Self + S4U2Proxy against that target.

---

## Failure Modes

Three recurring configuration flaws turn legitimate delegation into full domain escalation:

1. **Unconstrained Delegation on non-Domain Controllers:** Domain Controllers legitimately carry `TRUSTED_FOR_DELEGATION`, but member servers or workstations with this flag become lateral-movement magnets. Coercing a DC computer account or Tier-0 admin to authenticate to a compromised unconstrained host drops a privileged TGT directly into memory.
2. **Protocol Transition without `Protected Users` / sensitive flags:** A service account with `TRUSTED_TO_AUTH_FOR_DELEGATION` can forge S4U2Self tickets for high-privilege accounts unless those accounts belong to `Protected Users` or carry `Account is sensitive and cannot be delegated`.
3. **Permissive ACLs on Computer Objects + Non-Zero `ms-DS-MachineAccountQuota`:** By default, authenticated AD users can join up to 10 machine accounts (`ms-DS-MachineAccountQuota = 10`). If an attacker also holds `GenericWrite`, `WriteProperty`, or `WriteDACL` on a target server object, they can write a newly created computer's SID into `msDS-AllowedToActOnBehalfOfOtherIdentity` and impersonate a Domain Admin to that server.

---

## Concrete Reference Implementation: AD Auditing

Run the following read-only PowerShell audit from an administrative workstation with the `ActiveDirectory` module to enumerate risky delegation flags, RBCD descriptors, and machine-account quota settings:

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

# 3. Objects with RBCD configured + domain MachineAccountQuota
Get-ADObject -LDAPFilter "(msDS-AllowedToActOnBehalfOfOtherIdentity=*)" `
  -Properties Name, ObjectClass, msDS-AllowedToActOnBehalfOfOtherIdentity |
  Select-Object Name, ObjectClass

(Get-ADDomain).DistinguishedName | ForEach-Object {
  Get-ADObject -Identity $_ -Properties 'ms-DS-MachineAccountQuota'
} | Select-Object 'ms-DS-MachineAccountQuota'
```

Representative audit output from a lab domain highlights an exposed file server, a web service with Protocol Transition enabled, and the default machine-account quota:

```text
Name        DNSHostName              OperatingSystem
----        -----------              ---------------
APP-LEGACY  app-legacy.corp.local    Windows Server 2019 Standard

Account     ProtocolTransition AllowedTargets
-------     ------------------ --------------
svc_portal                True cifs/files01.corp.local; HTTP/api01.corp.local

ms-DS-MachineAccountQuota
-------------------------
                       10
```

---

## Verification & Telemetry

Preventive ACL cleanup should be paired with continuous Windows Security log monitoring on Domain Controllers:

- **Event ID 5136 (Directory Service Changes):** Alert when `AttributeLDAPDisplayName` equals `msDS-AllowedToActOnBehalfOfOtherIdentity` or `msDS-AllowedToDelegateTo` outside approved change tickets.
- **Event ID 4769 (Kerberos Service Ticket Operations):** Watch for S4U2Proxy / S4U2Self anomalies—especially `ServiceName` matching a host SPN requested by a freshly created machine account (`*$`) or unexpected RC4 encryption downgrades (`TicketEncryptionType: 0x17`).

```text
# Splunk SPL hunt for non-DC 4769 RC4 requests and RBCD attribute writes
(index=wineventlog EventCode=5136
  AttributeLDAPDisplayName IN ("msDS-AllowedToActOnBehalfOfOtherIdentity", "msDS-AllowedToDelegateTo"))
OR
(index=wineventlog EventCode=4769 TicketEncryptionType=0x17
  Service_Name!="*$" Target_User_Name="*$@*")
| table _time, ComputerName, EventCode, SubjectUserName, Target_User_Name, Service_Name, AttributeValue
```

---

## Production Checklist

- **Enforce `Protected Users`:** Place all Tier-0, Domain Admin, and Enterprise Admin accounts into `Protected Users` and mark legacy service accounts with `AccountIsSensitive` (`NOT_DELEGATED`).
- **Eliminate Unconstrained Delegation:** Migrate every non-DC host off `TRUSTED_FOR_DELEGATION` onto tightly scoped Constrained Delegation or RBCD without Protocol Transition.
- **Zero Out `ms-DS-MachineAccountQuota`:** Set `ms-DS-MachineAccountQuota` to `0` at the domain root and delegate workstation-join rights strictly to dedicated provisioning groups.
- **Audit Computer Object ACLs:** Regularly inspect `GenericAll`, `GenericWrite`, `WriteDACL`, and `WriteProperty` permissions on Tier-0 and Tier-1 server objects using BloodHound or PowerView in authorized purple-team reviews.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/krypton/sui.gif)
