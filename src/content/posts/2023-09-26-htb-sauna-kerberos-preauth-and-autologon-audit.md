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
readingTime: 4
---

Hello everyone — **SuiiKawaii** back in the blue-team booth! 💙 Today we're examining **HTB — Sauna** (`EGOTISTICAL-BANK.LOCAL`), a textbook Active Directory chain where two seemingly minor hygiene oversights—unauthenticated Kerberos user enumeration combined with cleartext `Winlogon` AutoLogon registry keys—escalate straight to domain replication compromise.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## Lab Architecture & Exposure Chain

Unlike exploits that rely on memory corruption or missing patches, Sauna breaks down purely through **configuration drift**:

- **Perimeter Recon:** A public corporate website lists employee names (`Fergus Smith`, `Hugo Bear`, `Steven Kerb`), giving an external analyst candidate usernames for `EGOTISTICAL-BANK.LOCAL`.
- **Foothold (`fsmith`):** Kerberos `AS-REQ` error codes reveal valid principals, and `fsmith` has `DONT_REQ_PREAUTH` enabled—exposing an offline-crackable AS-REP hash.
- **Lateral Escalation (`svc_loanmgr` → Domain Admin):** Local enumeration reveals cleartext `DefaultPassword` credentials inside `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon`. That service account (`svc_loanmgr`) carries `DS-Replication-Get-Changes-All` rights on the domain object.

---

## Kerberos Username Enumeration & Pre-Auth Posture

Even before AS-REP roasting begins, Kerberos KDCs act as an unauthenticated **username oracle** by default. When a client sends an `AS-REQ` for a nonexistent principal, the KDC returns `KDC_ERR_C_PRINCIPAL_UNKNOWN (6)`. When the principal exists and requires pre-auth, it returns `KDC_ERR_PREAUTH_REQUIRED (25)`—and when pre-auth is disabled, it hands back the encrypted TGT directly.

From a Linux audit workstation, security teams can validate exposure using `kerbrute` and `impacket-GetNPUsers`:

```bash
# Audit username enumeration oracle & pre-auth status from Linux
kerbrute userenum -d EGOTISTICAL-BANK.LOCAL --dc 10.10.10.175 candidates.txt

# Verify whether any valid account lacks Kerberos pre-authentication
impacket-GetNPUsers EGOTISTICAL-BANK.LOCAL/ -usersfile valid_users.txt -no-pass -dc-ip 10.10.10.175
```

Typical audit output distinguishes hardened accounts from exposed ones at a glance:

```text
2023/10/04 14:12:03 >  [+] VALID USERNAME:        hbear@EGOTISTICAL-BANK.LOCAL
2023/10/04 14:12:03 >  [+] VALID USERNAME (NO PREAUTH): fsmith@EGOTISTICAL-BANK.LOCAL
2023/10/04 14:12:04 >  Done! Tested 120 usernames (2 valid) in 0.412 seconds
```

Notice why `fsmith` shows `(NO PREAUTH)`: the KDC responded with an `AS-REP` immediately instead of challenging with `PREAUTH_REQUIRED`.

---

## Inspecting Cleartext Winlogon AutoLogon Artifacts

Once authenticated on the host as `fsmith`, standard post-compromise triage checks `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon`. Because the registry key is **readable by all authenticated local users**, storing `AutoAdminLogon = 1` with `DefaultPassword` in `Winlogon` exposes the service account's plaintext password to any low-privilege session on that machine.

Auditors and system administrators can scan and remediate `Winlogon` secrets across fleet endpoints with PowerShell:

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

If an automated kiosk or workstation genuinely requires unattended sign-in, Microsoft's Sysinternals `Autologon` stores the secret encrypted inside **LSA Secrets** (`HKLM\SECURITY\Policy\Secrets\$DefaultPassword`), which requires `SYSTEM` privileges to read—never plaintext `Winlogon` values. Better yet, replace interactive service accounts like `svc_loanmgr` with **Group Managed Service Accounts (gMSAs)** so no human or registry key ever stores a static password.

---

## Telemetry & Continuous Compliance Auditing

Detecting both `Winlogon` tampering and Kerberos enumeration bursts requires combining endpoint registry telemetry with DC authentication logs.

First, monitor `Winlogon` writes via Sysmon Event ID 13 so any admin script re-introducing `DefaultPassword` triggers an immediate alert:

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

Second, verify your Domain Controller audit policy enables **Kerberos Authentication Service** (`4768`, `4771`) so high-rate `KDC_ERR_C_PRINCIPAL_UNKNOWN` (`0x6`) sweeps from a single source IP stand out clearly:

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

## Hardening Playbook

- **Eliminate `DONT_REQ_PREAUTH`:** Audit `userAccountControl` weekly and alert on any account modified to skip Kerberos pre-authentication.
- **Ban cleartext `DefaultPassword`:** Enforce a GPO or DSC baseline that deletes `Winlogon\DefaultPassword` and disables `AutoAdminLogon` on servers and domain-joined workstations.
- **Follow username standardization carefully without relying on obscurity:** Kerberos pre-auth still allows principal enumeration over port `88`; pair strong 14+ character passphrases, MFA on interactive portals, and rate-based alerting on `4768`/`4771` failure bursts.
- **Audit replication rights (`svc_loanmgr`):** Restrict `DS-Replication-Get-Changes` / `Get-Changes-All` strictly to Domain Controllers and explicitly authorized Entra ID Connect sync principals.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
