---
title: "HTB — Sauna: Auditing Windows AutoLogon Registry Keys & Pre-Auth Policies"
description: "Disabling cleartext Winlogon DefaultPassword keys and enforcing strong Kerberos policies — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-10-04"
slug: "htb-sauna-kerberos-preauth-and-autologon-audit"
category: "Linux"
series: "hackthebox"
seriesOrder: 18
difficulty: "Intermediate"
tags: ["hackthebox", "active-directory", "windows-logs", "priv-esc"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 6
---

Most security audits prioritize missing patches, yet **HTB — Sauna** (`EGOTISTICAL-BANK.LOCAL`) unravels without a single software vulnerability or memory-corruption exploit. Every step in the breach path stems from routine configuration drift: Kerberos error-code asymmetry leaking valid principals, an account exempted from pre-authentication, and a world-readable Windows registry key left behind for unattended logon.

![Suisei Intro](/assets/images/natas/suipad.gif)

---

## Zero-Exploit Exposure: How Two Hygiene Gaps Chain Together

Sauna's attack surface spans three consecutive misconfigurations across the perimeter, directory identity, and host registry:

```text
Public Website (staff names)
       │
       ▼
Port 88 AS-REQ Oracle ──▶ fsmith (NO PREAUTH) ──▶ Offline AS-REP Crack
                                                         │
                                              WinRM/Host ▼
                                            HKLM\...\Winlogon\DefaultPassword
                                                         │
                                                         ▼
                                            svc_loanmgr (Get-Changes-All) ──▶ DCSync
```

Each oversight looks minor on its own—an employee "About Us" page, a legacy pre-auth exception, an AutoLogon registry shortcut for a service account—yet chaining them bridges directly from unauthenticated OSINT to domain credential extraction without triggering a single exploit-prevention rule or memory guard.

---

## Why Kerberos Still Acts as a Username Oracle (With or Without Pre-Auth)

By protocol design, a Windows Key Distribution Center (KDC) answers `KRB_AS_REQ` packets differently depending on account state before any password is verified. Because this error differentiation occurs at the KDC pre-authentication layer, an external scanner on the network only needs port `88` reachable to map active AD principals:

- **`KDC_ERR_C_PRINCIPAL_UNKNOWN (0x6 / 6)`:** The requested `sAMAccountName` does not exist in Active Directory.
- **`KDC_ERR_PREAUTH_REQUIRED (0x19 / 25)`:** The principal exists and enforces Kerberos pre-authentication.
- **`AS-REP` (ticket returned directly):** The principal exists *and* has `DONT_REQ_PREAUTH` enabled (`userAccountControl` bit `0x400000`), handing back an encrypted blob ready for offline cracking.

From a Linux audit host, defenders can test both username enumeration exposure and pre-auth posture in seconds using `kerbrute` and `impacket-GetNPUsers`:

```bash
# Audit username enumeration oracle & pre-auth status from Linux
kerbrute userenum -d EGOTISTICAL-BANK.LOCAL --dc 10.10.10.175 candidates.txt

# Verify whether any valid account lacks Kerberos pre-authentication
impacket-GetNPUsers EGOTISTICAL-BANK.LOCAL/ -usersfile valid_users.txt -no-pass -dc-ip 10.10.10.175
```

```text
2023/10/04 14:12:03 >  [+] VALID USERNAME:        hbear@EGOTISTICAL-BANK.LOCAL
2023/10/04 14:12:03 >  [+] VALID USERNAME (NO PREAUTH): fsmith@EGOTISTICAL-BANK.LOCAL
2023/10/04 14:12:04 >  Done! Tested 120 usernames (2 valid) in 0.412 seconds
```

Here is the subtle operational takeaway many teams miss: **enabling pre-authentication does not stop username enumeration** (`hbear` is still confirmed valid via error `25` vs error `6`). Because predictable `firstinitial + lastname` formats (`fsmith`, `hbear`) can be probed quietly over UDP or TCP port `88` without incrementing bad-password lockout counters—only `KDC_ERR_PREAUTH_FAILED (24)` counts toward failed logon thresholds, whereas `6` and `25` happen before password validation—tools like `kerbrute` can sweep an entire corporate directory completely undetected by standard account-lockout policies. Organizations therefore cannot treat AD usernames as secrets; resilience depends on long passphrases, universal pre-auth enforcement, and rate-based alerting on `4768`/`4771` anomaly bursts.

In addition, check whether legacy service accounts still allow **RC4-HMAC (`etype 23`)**. Even when an account like `fsmith` is uncovered via `GetNPUsers`, cracking speed depends heavily on whether the returned `AS-REP` uses unsalted RC4 (`$krb5asrep$23$...`) or salted AES-256 (`etype 18`), where PBKDF2 stretching dramatically raises attacker compute cost.

---

## Registry DACLs Under the Hood: `Winlogon` vs. LSA Secrets vs. gMSA

Landing on the host as `fsmith` via WinRM immediately puts local credential storage in scope. Windows stores legacy AutoLogon settings under `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon`. By default, `HKLM\SOFTWARE` grants **`BUILTIN\Users` Read (`R`)** permissions—so if an administrator sets `AutoAdminLogon = 1` alongside a plaintext `DefaultPassword` value, **every unprivileged local user or WinRM session on that host can read the password in cleartext**.

Audit and purge exposed `Winlogon` secrets across domain endpoints with PowerShell:

```powershell
$WinlogonPath = "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon"
$Props = Get-ItemProperty -Path $WinlogonPath

[PSCustomObject]@{
    AutoAdminLogon    = $Props.AutoAdminLogon
    DefaultDomainName = $Props.DefaultDomainName
    DefaultUserName   = $Props.DefaultUserName
    HasPlaintextPass  = [bool]$Props.DefaultPassword
}

# Remediation: disable AutoLogon and purge cleartext DefaultPassword
if ($Props.AutoAdminLogon -eq "1" -or $Props.DefaultPassword) {
    Set-ItemProperty -Path $WinlogonPath -Name "AutoAdminLogon" -Value "0"
    Remove-ItemProperty -Path $WinlogonPath -Name "DefaultPassword" -ErrorAction SilentlyContinue
}
```

Understanding the storage tiers helps avoid half-measures when remediating automated logon hosts:
- **Plaintext `Winlogon\DefaultPassword`:** Readable by any authenticated user (`fsmith`) because `HKLM\SOFTWARE` inherits read access for `BUILTIN\Users`. Anyone landing on the host via WinRM, SSH, or an unprivileged desktop session can query the value directly via `reg query`. Never acceptable in production.
- **Sysinternals `Autologon` (LSA Secrets):** Moves the password into `HKLM\SECURITY\Policy\Secrets\$DefaultPassword` encrypted under the machine's LSA key. Unprivileged users can no longer read it, **but** any local administrator or `SYSTEM` process can still decrypt LSA Secrets (`secretsdump` / `lsadump::secrets`), and the underlying account (`svc_loanmgr`) still holds static credentials that may grant domain-wide privileges if reused across hosts.
- **Group Managed Service Accounts (`gMSA`):** Eliminates static passwords and registry keys entirely by letting Active Directory rotate 240-byte machine-managed credentials automatically and restricting password retrieval (`msDS-ManagedPassword`) strictly to authorized computer principals in `PrincipalsAllowedToRetrieveManagedPassword`.

In Sauna, `svc_loanmgr` also held `DS-Replication-Get-Changes-All` on the domain object—meaning one readable `DefaultPassword` value in `Winlogon` escalated straight from a standard user shell to full `DCSync`, allowing offline extraction of every domain credential hash including `krbtgt` and `Administrator`. Always verify `Get-Acl` on both `Winlogon` and the domain root whenever an unattended service account is discovered.

---

## Endpoint & DC Detection Engineering

Catching both registry secret sprawl and Kerberos recon requires pairing endpoint Sysmon telemetry with Domain Controller authentication logs.

First, monitor `Winlogon` registry writes via Sysmon Event ID 13 so any provisioning script re-creating `DefaultPassword` raises an immediate high-severity alert, and pair that with periodic fleet sweeps checking `reg query "HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon" /v DefaultPassword` during host compliance checks:

```yaml
title: Cleartext Winlogon DefaultPassword Registry Write
id: a4c19b30-28f4-4d19-8b3d-991a0e6d2c11
status: stable
description: Alerts when AutoAdminLogon or DefaultPassword is written to the Winlogon registry key.
logsource:
  category: registry_set
  product: windows
detection:
  selection:
    EventType: SetValue
    TargetObject|endswith:
      - '\Microsoft\Windows NT\CurrentVersion\Winlogon\DefaultPassword'
      - '\Microsoft\Windows NT\CurrentVersion\Winlogon\AutoAdminLogon'
  condition: selection
level: high
tags:
  - attack.credential_access
  - attack.t1552.002
```

Second, ensure DC `AuditPol` enables **Kerberos Authentication Service** (`4768`, `4771`) so high-velocity `0x6` (`KDC_ERR_C_PRINCIPAL_UNKNOWN`) sweeps from a single source IP stand out in your SIEM—specifically by correlating distinct `TargetUserName` cardinality (`dc(TargetUserName) > 25` over a 60-second window per `IpAddress`) rather than single failed logons—and restrict Kerberos ciphers to AES via Group Policy:

```ini
; Baseline AuditPol & Kerberos Policy Snippet (GptTmpl.inf)
[Event Audit]
AuditAccountLogon = 3        ; Success and Failure (4768 / 4771)
AuditDSAccess = 3            ; Directory Service Access (4662 / 5136)

[Registry Values]
; Disable RC4-HMAC where legacy compatibility is not required (AES128 + AES256 only = 0x18 = 24)
MACHINE\Software\Microsoft\Windows\CurrentVersion\Policies\System\Kerberos\Parameters\SupportedEncryptionTypes=4,24
```

---

## Operational Hardening Checklist

- **Eliminate `DONT_REQ_PREAUTH`:** Audit `userAccountControl` weekly and alert immediately if any principal is modified to bypass Kerberos pre-authentication.
- **Ban cleartext `DefaultPassword`:** Enforce a GPO or Desired State Configuration (DSC) baseline that deletes `Winlogon\DefaultPassword` and sets `AutoAdminLogon = 0` on servers and domain-joined hosts.
- **Replace static service passwords with gMSAs:** Migrate unattended service accounts like `svc_loanmgr` to Group Managed Service Accounts and never leave privileged replication accounts signed into interactive consoles or mapped to scheduled tasks with stored passwords.
- **Audit replication permissions (`Get-Changes-All`):** Restrict `DS-Replication-Get-Changes` and `DS-Replication-Get-Changes-All` strictly to Domain Controllers and explicitly vetted directory-sync principals, and verify `Event ID 4662` replication telemetry in your SIEM against an explicit DC allowlist.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)
