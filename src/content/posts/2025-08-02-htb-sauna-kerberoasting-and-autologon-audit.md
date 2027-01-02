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
readingTime: 6
---

Kerberos v5 (`RFC 4120`) was engineered for mutual verification, yet its initial unauthenticated `AS-REQ` handshake quietly acts as a username oracle against any reachable Domain Controller. Send a single `AS-REQ` packet to TCP/UDP port `88` with zero credentials: if the KDC replies `KDC_ERR_C_PRINCIPAL_UNKNOWN` (`0x6`), the account doesn't exist; if it replies `KDC_ERR_PREAUTH_REQUIRED` (`0x19`), you just confirmed a valid domain principal without touching bad-password counters or triggering an account lockout.

On **Hack The Box — Sauna**, an external corporate site lists employee names, which trivially map into candidate domain logins (`flast`). From there, three real-world Active Directory misconfigurations stack together: unauthenticated Kerberos username confirmation, an account with pre-authentication disabled (`DONT_REQ_PREAUTH`) sitting in `Remote Management Users`, and a cleartext `Winlogon` `AutoLogon` password sitting in the Windows Registry.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## Kerberos `AS-REQ` Mechanics & Pre-Authentication Bypass

In a standard Active Directory login, Kerberos pre-authentication requires the client to prove knowledge of its password *before* the KDC hands back an encrypted Ticket Granting Ticket (TGT) session blob. Specifically, the client attaches a `PA-ENC-TIMESTAMP` `padata` structure—the current UTC timestamp encrypted with the user's long-term key, derived via `String2Key` for AES256 (`etype 18`) or RC4-HMAC (`etype 23`).

```text
  Client                              KDC (Port 88)
  ──────                              ─────────────
  1. AS-REQ (unknown user)       ───▶ KRB_ERROR: KDC_ERR_C_PRINCIPAL_UNKNOWN (0x06)

  2. AS-REQ (no padata, normal)  ───▶ KRB_ERROR: KDC_ERR_PREAUTH_REQUIRED    (0x19)
                                      (confirms user exists; no lockout counter incremented)

  3. AS-REQ (DONT_REQ_PREAUTH)   ───▶ AS-REP containing enc-part encrypted with user's key
                                      (AS-REP Roastable offline -> $krb5asrep$23$...)
```

When an account has `DoesNotRequirePreAuth` set (`UserAccountControl` bit `0x400000`, `4194304`), the KDC skips timestamp verification and returns an `AS-REP` immediately. The `enc-part` of that `AS-REP` (which wraps the session key and timestamps) is encrypted directly with the user's long-term key. An attacker captures that single UDP/TCP reply and runs offline cracking against it without ever generating a failed-password event (`Event ID 4771`).

Two subtle protocol details govern how painful this exposure becomes in practice:
1. **Encryption-type downgrade (`etype` selection):** During `AS-REQ`, the client supplies an ordered preference list of supported ciphers. If a tool requests `etype 23` (RC4-HMAC, derived directly from the user's NT hash) and the account is not locked to AES via `msDS-SupportedEncryptionTypes`, the KDC happily encrypts the `AS-REP` with RC4 (`$krb5asrep$23$`). On modern GPUs, RC4 cracks orders of magnitude faster than salted AES256-CTS-HMAC-SHA1-96 (`etype 18`), which uses PBKDF2-HMAC-SHA1 key derivation (`4096` iterations by default).
2. **Why FAST armoring (`RFC 6113`) matters:** Without Kerberos FAST (`PA-FX-FAST`)—which wraps `AS-REQ`/`AS-REP` exchanges inside an armored tunnel keyed by the workstation's machine account—pre-auth errors (`0x06` vs `0x19`) remain visible to unauthenticated clients on any network path that can reach TCP/UDP `88`.

It is worth distinguishing two related Kerberos attacks that often get lumped together in notes:
- **AS-REP Roasting (`Event ID 4768`):** Targets users with `DONT_REQ_PREAUTH` (`PreAuthType: 0`) via unauthenticated `AS-REQ` frames—no domain credentials needed up front.
- **Kerberoasting (`Event ID 4769`):** Requires an existing domain TGT first, then requests a `TGS-REP` for any account holding a `ServicePrincipalName` (`SPN`), cracking the service ticket encrypted with the service account's key.

In enterprise environments, `DONT_REQ_PREAUTH` usually lingers from legacy Unix Kerberos integrations or old Java appliances that were retired years ago. Auditing both flags routinely keeps dormant accounts from becoming silent offline cracking targets:

```powershell
# Audit AD users for disabled pre-auth or Kerberoastable SPNs & weak encryption
Import-Module ActiveDirectory

Get-ADUser -Filter 'DoesNotRequirePreAuth -eq $true' `
  -Properties DoesNotRequirePreAuth, Enabled, LastLogonDate |
  Select-Object SamAccountName, Enabled, DoesNotRequirePreAuth, LastLogonDate

Get-ADUser -Filter 'ServicePrincipalName -ne "$null"' `
  -Properties ServicePrincipalName, PasswordLastSet, 'msDS-SupportedEncryptionTypes' |
  Select-Object SamAccountName, PasswordLastSet, 'msDS-SupportedEncryptionTypes',
    @{N='SPNs';E={$_.ServicePrincipalName -join '; '}}
```

---

## WinRM Scoping & Why `Winlogon` Secrets Leak

Cracking an `AS-REP` hash only grants interactive host access if the compromised account is authorized to open a remote session. On Windows hosts, WinRM listens on HTTP `5985` or HTTPS `5986`, and membership in `Remote Management Users` (`S-1-5-32-580`) permits remote PowerShell sessions without full local Administrator rights. Standard user accounts rarely have any reason to sit in `Remote Management Users` on a Domain Controller or member server. Notice also that while WinRM over `5985` still encrypts the SOAP/WS-Management payload at the message layer when Negotiate/Kerberos GSSAPI (`Wrap`/`Unwrap`) is active, failing to enforce HTTPS `5986` leaves hosts vulnerable if `AllowUnencrypted` is flipped on or if clients fall back to NTLM without channel binding.

Once authenticated onto a Windows host, legacy kiosk, lab, or automated reporting builds frequently enable `AutoAdminLogon`. By default, Windows reads those credentials directly out of `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon`:

- `AutoAdminLogon = "1"`
- `DefaultUserName` / `DefaultDomainName`
- `DefaultPassword` (stored in **cleartext** inside `HKLM`, readable by any authenticated `BUILTIN\Users` session!)

Note a critical implementation nuance: when administrators configure auto-login via Sysinternals `Autologon.exe`, Windows deletes `DefaultPassword` from `Winlogon` and stores it inside LSA Secrets (`HKLM\SECURITY\Policy\Secrets\DefaultPassword`), which requires `SYSTEM` privileges to read. When someone sets `DefaultPassword` manually via Group Policy Preferences, PowerShell provisioning scripts, or `regedit`, it stays plaintext in `HKLM` for every local user to read. Even moving the password into LSA Secrets only raises the bar to `SYSTEM`—once an operator reaches local admin, `SYSTEM` can still extract LSA Secrets, which is why interactive auto-logon should never be used on multi-user servers or high-privilege accounts.

```powershell
# Audit Winlogon registry values and Remote Management Users membership
$winlogon = "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon"
Get-ItemProperty $winlogon |
  Select-Object AutoAdminLogon, DefaultDomainName, DefaultUserName, DefaultPassword

# Remediation: disable AutoAdminLogon and remove plaintext DefaultPassword
Set-ItemProperty -Path $winlogon -Name "AutoAdminLogon" -Value "0"
Remove-ItemProperty -Path $winlogon -Name "DefaultPassword" -ErrorAction SilentlyContinue

# Confirm Remote Management Users holds only authorized admin/bastion groups
Get-LocalGroupMember -Group "Remote Management Users"
```

If an unattended workload genuinely needs persistent credentials, replace interactive auto-logon with a **Group Managed Service Account (gMSA)** (`New-ADServiceAccount`) or a scheduled task running under a restricted service identity whose secret lives in LSA—never `Winlogon`.

---

## Network Telemetry & Blue-Team Detection

At the packet layer, Kerberos user enumeration and AS-REP Roasting look starkly different from normal domain workstation traffic. Inspecting captures with `tshark` quickly isolates KDC error bursts or unauthenticated RC4 `AS-REP` responses:

```bash
# Flag Kerberos unknown-principal probes (0x06) or AS-REP frames (msg_type 11)
tshark -r dc_traffic.pcap -Y "kerberos.error_code == 6 || kerberos.msg_type == 11" \
  -T fields -e frame.time -e ip.src -e kerberos.CNameString -e kerberos.etype
```

In Domain Controller Security logs, correlate `Event ID 4768` (*A Kerberos authentication ticket (TGT) was requested*). Normal clients send `PreAuthType: 2` (`PA-ENC-TIMESTAMP`) or `15` (`PKINIT`); an AS-REP Roast logs `PreAuthType: 0`—often paired with RC4 downgrade (`TicketEncryptionType: 0x17`) when the tool requests a faster cracking cipher:

```yaml
title: Kerberos AS-REQ User Enumeration or AS-REP Roasting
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

For `selection_enum`, apply a threshold (e.g., >10 `Status: 0x6` events from a single source IP within 60 seconds) to filter out single-typo logins. For quick triage on a Domain Controller without a SIEM, query Security logs directly with PowerShell (`Get-WinEvent -FilterHashtable @{LogName='Security'; Id=4768,4769}`) and filter for `PreAuthType = 0` or `TicketEncryptionType = 0x17` (which catches both AS-REP Roasting on `4768` and RC4 Kerberoasting `TGS-REQ` requests on `4769`). Pair those alerts with a scheduled GPO/EDR compliance check auditing `Winlogon\DefaultPassword`, enforcing AES256-only Kerberos encryption (`msDS-SupportedEncryptionTypes = 0x18` or `0x1c`), keeping `Remote Management Users` empty on Domain Controllers, and scoping WinRM firewall rules (`5985`/`5986`) strictly to jump-host subnets.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
