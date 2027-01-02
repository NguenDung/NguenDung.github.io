---
title: "HTB — Fuse: Hardening Print Spooler & SeLoadDriverPrivilege Audits"
description: "Disabling Print Spooler on servers and enforcing password expiration hygiene — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-11-11"
slug: "htb-fuse-printer-spooler-and-password-rotation"
category: "Linux"
series: "hackthebox"
seriesOrder: 23
difficulty: "Intermediate"
tags: ["hackthebox", "active-directory", "priv-esc", "blue-team"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 4
---

Konbanwa, **SuiiKawaii** here! ✨ **HTB — Fuse** is a classic Active Directory print-server assessment that connects two seemingly routine operational habits—publishing verbose printer queue logs and rotating predictable seasonal passwords—to one of Windows' highest-risk user rights: **`SeLoadDriverPrivilege`**. Here is how those trust gaps look during an audit and how to lock them down cleanly.

![Suisei Linux](/assets/images/picoctf/suisei-2.gif)

## Engagement Context: Print Infrastructure & AD Hygiene

Enterprise print servers sit in an awkward trust zone: they serve unauthenticated or broad internal web queues (`PaperCut` / IPP status pages), hold AD service accounts with elevated group memberships such as **Print Operators**, and run the **Print Spooler (`Spooler`)** service with `SYSTEM` privileges. Fuse demonstrates how small leaks in print metadata cascade into domain host escalation when password policies and Windows privilege assignments are lax.

---

## Auditing Print Queues & Password Expiration Workflows

During initial reconnaissance from a Linux audit workstation, print-status web interfaces and anonymous RPC queries frequently expose user account names, workstation hostnames, and even document titles containing temporary onboarding strings or seasonal passwords. Furthermore, when an account's password is flagged `STATUS_PASSWORD_MUST_CHANGE`, administrators sometimes set a predictable initial password intending the user to change it on first logon—leaving a window where that stale default works via password-change flows (`smbpasswd`).

```bash
# Checking AD password age & must-change status safely from a Linux audit host
$ ldapsearch -x -H ldap://dc.fuse.local -D "audit@fuse.local" -W \
    -b "DC=fuse,DC=local" "(objectClass=user)" sAMAccountName pwdLastSet userAccountControl

# Sample output flag analysis:
# pwdLastSet: 0          -> User must change password at next logon
# userAccountControl: 512 -> NORMAL_ACCOUNT (password expires per domain policy)
```

Two operational lessons jump out from this audit:
- **Sanitize print job metadata:** Disable public/unauthenticated print-log portals (`http://<host>/printers` or PaperCut public logs) and avoid including user emails or document names in unauthenticated status views.
- **Ban predictable seasonal rotation:** Forced 90-day rotation into patterns like `Fabricorp01` weakens security rather than strengthening it. Follow NIST SP 800-63B guidance: use long passphrases, screen against breached-password dictionaries, and reserve forced resets for suspected compromise.

---

## Why `SeLoadDriverPrivilege` Is Equivalent to Kernel-Level Access

In Active Directory, members of the built-in **Print Operators** group automatically receive **`SeLoadDriverPrivilege`** so they can install printer drivers locally. On modern hosts, however, `SeLoadDriverPrivilege` allows the user to call `NtLoadDriver` against registry driver keys under `HKCU` (bypassing `HKLM` ACLs) to load *any* signed legacy driver—including third-party drivers known to contain arbitrary kernel read/write bugs (BYOVD, Bring Your Own Vulnerable Driver).

Because kernel memory access equals `SYSTEM` control, `SeLoadDriverPrivilege` must be treated as equivalent to **Domain/Local Administrator** during privilege audits:

```powershell
# Audit which users/groups hold SeLoadDriverPrivilege on a host
$tempCfg = "$env:TEMP\secpol_audit.cfg"
secedit /export /cfg $tempCfg /quiet
Select-String -Path $tempCfg -Pattern "SeLoadDriverPrivilege"
Remove-Item $tempCfg -Force
```

If an audit returns `SeLoadDriverPrivilege = *S-1-5-32-544,*S-1-5-32-550` (`Administrators` and `Print Operators`), any compromised service account placed into `Print Operators` inherits kernel-driver loading rights across every server where that GPO applies.

---

## Server Hardening: Disabling Spooler & Auditing Driver Policies

Every server that does not physically manage shared printers—especially Domain Controllers, file servers, and jump hosts—should have the Print Spooler stopped and disabled to eliminate both local and remote RPC spooler attack surfaces:

```powershell
# Disable Print Spooler on non-print servers and verify HVCI / Vulnerable Driver Blocklist
$spooler = Get-Service -Name Spooler -ErrorAction SilentlyContinue
if ($spooler -and $spooler.Status -eq 'Running') {
    Stop-Service -Name Spooler -Force
}
Set-Service -Name Spooler -StartupType Disabled

# Verify Microsoft Vulnerable Driver Blocklist & Memory Integrity (HVCI)
Get-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Control\CI\Config" `
    -Name "VulnerableDriverBlocklistEnable" -ErrorAction SilentlyContinue
Get-CimInstance -ClassName Win32_DeviceGuard -Namespace root\Microsoft\DeviceGuard |
    Select-Object SecurityServicesRunning
```

At the Active Directory GPO level, explicitly overwrite `SeLoadDriverPrivilege` under **Computer Configuration -> Policies -> Windows Settings -> Security Settings -> Local Policies -> User Rights Assignment** so only `BUILTIN\Administrators` holds it, and move printer deployment to signed **Point and Print** packages restricted to administrators.

---

## Blue-Team Detection & Remediation Matrix

Monitoring driver loads outside standard Windows directories catches abuse of `SeLoadDriverPrivilege` immediately in SIEM/EDR telemetry:

```yaml
title: Suspicious Kernel Driver Load Outside System32
status: experimental
logsource:
  product: windows
  category: driver_load
detection:
  selection:
    EventID: 6
  filter_standard:
    ImageLoaded|startswith:
      - 'C:\Windows\System32\drivers\'
      - 'C:\Windows\System32\DriverStore\'
  condition: selection and not filter_standard
level: high
```

- **Disable `Spooler` via GPO** on all Domain Controllers and application servers.
- **Audit `Print Operators` and `SeLoadDriverPrivilege`** regularly; never grant `Print Operators` to service accounts.
- **Enable HVCI & the Microsoft Vulnerable Driver Blocklist** so legacy vulnerable drivers cannot be loaded even if an account holds `SeLoadDriverPrivilege`.

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/binary/sui.gif)
