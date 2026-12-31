---
title: "Hack The Box — Sauna: AD Username Enumeration, WinRM & AutoLogon Risks"
description: "Understanding Kerberos user enumeration hygiene, WinRM access restrictions, and removing cleartext Windows AutoLogon registry secrets."
pubDate: "2025-09-01"
slug: "htb-sauna-kerberoasting-and-autologon-audit"
category: "Linux"
series: "hackthebox"
seriesOrder: 14
difficulty: "Intermediate"
tags: ["hackthebox","active-directory","windows-logs","priv-esc","blue-team"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Active Directory labs are at their best when every single step mirrors a real enterprise misconfiguration. **Sauna** highlights three classic AD hygiene failures that still appear in production domains: unauthenticated Kerberos username confirmation, AS-REP Roasting combined with broad WinRM access, and cleartext `AutoLogon` secrets sitting inside the Windows Registry.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## Lab Context: Active Directory Identity & Host Posture

In **Sauna**, an organization's public corporate website lists staff names and roles. Without touching an authenticated session, an external observer can validate which derived usernames (`flast`, `first.last`) exist in the domain simply by watching how the Key Distribution Center (KDC) answers unauthenticated `AS-REQ` frames on TCP/UDP port `88`.

Once valid accounts are identified, two subtle host and directory weaknesses turn initial reconnaissance into full domain compromise: an account configured with `DONT_REQ_PREAUTH` that also sits inside `Remote Management Users`, and a locally cached `Winlogon` credential used for service auto-login.

---

## Kerberos Pre-Authentication & Username Enumeration Hygiene

By protocol design, Kerberos v5 returns distinct error codes during `AS-REQ` exchange depending on whether a principal exists and whether pre-authentication is enforced:

```text
1) Unknown principal        -> KDC_ERR_C_PRINCIPAL_UNKNOWN (0x06)
2) Valid principal (normal) -> KDC_ERR_PREAUTH_REQUIRED    (0x19)
3) Valid + DONT_REQ_PREAUTH -> AS-REP containing encrypted TGT blob (AS-REP Roastable)
```

Because `0x19` versus `0x06` requires zero valid credentials, exposing Kerberos directly to untrusted networks lets attackers confirm valid domain usernames silently. Worse, any user with **Do not require Kerberos preauthentication** enabled receives an `AS-REP` encrypted with their own password-derived key—allowing offline cracking without locking out the account. Note that unlike noisy NTLM password spraying, `AS-REP` offline cracking triggers zero bad-password lockouts (`Event ID 4771` failure counters never increment) because the KDC issues a valid ticket response up front.

In practice, `DONT_REQ_PREAUTH` is almost always a leftover compatibility toggle from legacy Unix/application integrations that never got reverted. Even worse, if that service or user account shares a weak password policy or sits inside an elevated group, one `AS-REQ` frame is enough to compromise the session offline.

Audit Active Directory regularly to catch both AS-REP Roasting and weak-encryption Kerberoastable service accounts (`SPNs`):

```powershell
# Audit AD users for disabled Kerberos pre-authentication or active SPNs
Import-Module ActiveDirectory

Get-ADUser -Filter 'DoesNotRequirePreAuth -eq $true' -Properties DoesNotRequirePreAuth |
  Select-Object SamAccountName, Enabled, DoesNotRequirePreAuth

Get-ADUser -Filter 'ServicePrincipalName -ne "$null"' -Properties ServicePrincipalName, PasswordLastSet |
  Select-Object SamAccountName, PasswordLastSet, @{N='SPNs';E={$_.ServicePrincipalName -join '; '}}
```

---

## WinRM Access Scoping & Cleartext AutoLogon Registry Exposure

Even if an offline crack succeeds, it should not grant immediate interactive shell access on a Domain Controller or management host unless WinRM (`5985`/`5986`) membership is mis-scoped. Standard user accounts rarely belong in `Remote Management Users` on servers.

Once logged onto a Windows host, legacy kiosk or automated service deployments frequently leave cleartext credentials under `HKLM\...\Winlogon`, readable by any authenticated local user:

```powershell
# Audit Winlogon AutoLogon registry keys and remove cleartext DefaultPassword
$winlogon = "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon"
Get-ItemProperty $winlogon | Select-Object AutoAdminLogon, DefaultDomainName, DefaultUserName, DefaultPassword

# Remediation: disable AutoAdminLogon and delete DefaultPassword
Set-ItemProperty -Path $winlogon -Name "AutoAdminLogon" -Value "0"
Remove-ItemProperty -Path $winlogon -Name "DefaultPassword" -ErrorAction SilentlyContinue

# Verify Remote Management Users membership on the host
Get-LocalGroupMember -Group "Remote Management Users"
```

Never leave `DefaultPassword` in the registry—migrate unattended services to Group Managed Service Accounts (gMSAs) or dedicated scheduled tasks using LSA-protected secrets. Also restrict WinRM listeners to HTTPS (`5986`) with host-firewall rules scoped exclusively to administrative bastion jump hosts.

---

## Detection Queries and Remediation Playbook

On the blue-team side, Kerberos username spraying and AS-REP Roasting leave clear footprints in Domain Controller Security logs (`Event ID 4768` — *A Kerberos authentication ticket (TGT) was requested*). Specifically, look for bursts of `Status: 0x6` (unknown user) from a single client IP, or `PreAuthType: 0` paired with RC4 encryption (`0x17`):

```yaml
title: Kerberos AS-REQ Enumeration or AS-REP Roasting Activity
status: stable
logsource:
  product: windows
  service: security
detection:
  selection_enum:
    EventID: 4768
    Status: '0x6'
  selection_asrep:
    EventID: 4768
    PreAuthType: '0'
    TicketEncryptionType: '0x17'
  condition: selection_enum or selection_asrep
level: high
```

Summary hardening checklist:
- Enforce Kerberos pre-authentication domain-wide (`DoesNotRequirePreAuth = $false`) and disable legacy RC4 (`0x17`) in favor of AES256.
- Keep `Remote Management Users` empty on Domain Controllers and enforce jump-host firewall allowlists on WinRM.
- Continuously scan `Winlogon` registry keys across endpoints via EDR/GPO baselines to purge leftover `DefaultPassword` entries.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
