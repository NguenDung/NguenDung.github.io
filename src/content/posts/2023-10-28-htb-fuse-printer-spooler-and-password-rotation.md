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
readingTime: 6
---

Print servers sit in an awkward corner of Active Directory architecture: they broadcast verbose job metadata to internal subnets, run the **Print Spooler (`Spooler`)** service as `SYSTEM`, and rely on delegated groups like **Print Operators** that quietly carry kernel-level rights.

**HTB — Fuse** shows how those routine print-infrastructure habits—combined with forced seasonal password rotation and `STATUS_PASSWORD_MUST_CHANGE` onboarding shortcuts—turn a low-privilege service account into a full host compromise via **`SeLoadDriverPrivilege`**. Let's trace the mechanics and lock down both the AD policy layer and the Windows driver surface.

![Suisei Linux](/assets/images/picoctf/suisei-2.gif)

## Infrastructure Context: Print Queues, Password Policies & Kernel Rights

Enterprise print hosts rarely look like Tier-0 assets during threat modeling, yet they often bridge unauthenticated web status portals (`PaperCut` / IPP job logs) directly into domain-joined Windows servers.

```text
+-----------------------+     usernames & doc titles    +-------------------------+
|  Unauth Print Portal  | ----------------------------> |  AD / SMB Auth Audit    |
|  (IPP / PaperCut log) |   seasonal pwd + MUST_CHANGE  |  smbpasswd reset flow   |
+-----------------------+                               +------------+------------+
                                                                     |
                                                        Print        | member of
                                                        Operators    v
+-----------------------+     NtLoadDriver(HKCU\...)    +-------------------------+
|  Windows Kernel       | <---------------------------- |  SeLoadDriverPrivilege  |
|  BYOVD .sys driver    |     bypasses HKLM ACLs        |  enabled in token       |
+-----------------------+                               +-------------------------+
```

Three separate operational decisions create that escalation path: leaking operational metadata in print logs, assigning predictable temporary passwords, and leaving `Print Operators` mapped to `SeLoadDriverPrivilege` across servers.

---

## Print-Queue Metadata Leaks & `STATUS_PASSWORD_MUST_CHANGE`

During reconnaissance against a print host, unauthenticated web queues and anonymous MS-RPC queries (`MS-RPRN`) routinely expose valid `sAMAccountName` usernames, workstation hostnames, and even document filenames containing temporary onboarding notes or shared credentials. Print accounting tools such as PaperCut or CUPS status pages often log the full spool job title (`Microsoft Word - Onboarding_Creds_Q4.docx`) and client hostname on HTTP ports without requiring Kerberos or NTLM authentication, turning everyday print traffic into an Active Directory user-enumeration and metadata-leak feed.

Paired with legacy 90-day forced password rotation, administrators often end up issuing predictable seasonal strings (e.g., `Fabricorp01`) and setting `pwdLastSet = 0` (`STATUS_PASSWORD_MUST_CHANGE`, `0xC0000224`) so the user updates it on first logon. The catch is that while an interactive Kerberos TGT logon may fail or prompt, **SAMR password-change flows (`smbpasswd -r`) accept that stale initial password** to set a fresh one—turning a known onboarding default into live domain credentials before the legitimate owner ever logs in. Even worse, service accounts created during printer rollouts often end up excluded from MFA or Conditional Access policies because legacy SMB/IPP daemons cannot handle interactive prompts.

Auditing AD accounts from a management host highlights accounts stuck in that state or configured with weak expiration flags:

```bash
# Inspect pwdLastSet and userAccountControl bitmasks across domain users
$ ldapsearch -x -H ldap://dc.fuse.local -D "audit@fuse.local" -W \
    -b "DC=fuse,DC=local" "(objectClass=user)" sAMAccountName pwdLastSet userAccountControl

# Key attribute values to flag during review:
# pwdLastSet: 0             -> Account still waiting on first-logon password change
# userAccountControl: 512   -> NORMAL_ACCOUNT (0x0200)
# userAccountControl: 66048 -> NORMAL_ACCOUNT | DONT_EXPIRE_PASSWORD (0x10200)
```

Two practical fixes eliminate this surface immediately:
- **Strip public print telemetry:** Require authentication on PaperCut/CUPS/IPP status pages and scrub document titles and usernames from unauthenticated queue views.
- **Retire seasonal rotation:** Follow NIST SP 800-63B—drop arbitrary 90-day expiry schedules that push users toward predictable increments, enforce banned-password filtering against breach dictionaries, and generate unique random onboarding passwords with short expiration windows.

---

## Why `SeLoadDriverPrivilege` Equals Kernel Memory Access

In Active Directory, the built-in **Print Operators** group (`S-1-5-32-550`) is automatically granted **`SeLoadDriverPrivilege`** so technicians can install printer drivers locally. On Windows, however, `SeLoadDriverPrivilege` does far more than add `.inf` printer packages—it authorizes a user token to invoke the native `NtLoadDriver` system call.

Crucially, `NtLoadDriver` accepts a registry path pointing to a driver service definition—and that path does not have to live under `HKLM\SYSTEM\CurrentControlSet\Services` (which requires Administrator ACLs). A non-admin holding `SeLoadDriverPrivilege` can:
1. Enable `SeLoadDriverPrivilege` inside their own access token via `AdjustTokenPrivileges()`.
2. Write a minimal `ImagePath` + `Type = 1` (`SERVICE_KERNEL_DRIVER`) key under their own writable `HKCU` hive (`\Registry\User\<User-SID>\...`).
3. Call `NtLoadDriver` to load *any* signed `.sys` binary into Ring 0—including legacy third-party drivers with known arbitrary physical-memory or I/O primitives (**BYOVD**, Bring Your Own Vulnerable Driver).

Once a vulnerable driver exposes `MmMapIoSpace` or arbitrary kernel read/write, a non-admin process can overwrite its own `EPROCESS.Token` pointer with `SYSTEM`'s token. There is an important operational nuance auditors often miss: `SeLoadDriverPrivilege` appears **disabled** in `whoami /priv` by default until a process explicitly requests it via `AdjustTokenPrivileges`. Because it sits right there in the token's privilege mask, any process spawned by a Print Operator—including a compromised web shell or scheduled script—can enable it on demand without re-authenticating. That is why **`SeLoadDriverPrivilege` must always be audited as equivalent to Local Administrator**:

```powershell
# Export local security policy and inspect who holds SeLoadDriverPrivilege
$tempCfg = "$env:TEMP\secpol_audit.cfg"
secedit /export /cfg $tempCfg /quiet
Select-String -Path $tempCfg -Pattern "SeLoadDriverPrivilege"
Remove-Item $tempCfg -Force
```

If `SeLoadDriverPrivilege` includes `*S-1-5-32-550` (`Print Operators`), any service account placed in `Print Operators` inherits kernel driver loading on every server receiving that policy. Note also that disabling the `Spooler` service alone does **not** remove `SeLoadDriverPrivilege` from `Print Operators`—the user right stays assigned at the token level until you explicitly strip it in Group Policy.

---

## Hardening Print Spooler, Point and Print & Driver Policies

Every server that does not physically act as a dedicated print server—especially Domain Controllers, database hosts, and jump boxes—should have the **Print Spooler (`Spooler`)** disabled to remove both local driver-loading paths and remote `MS-RPRN` RPC coercion vectors:

```powershell
# 1. Stop and disable Print Spooler on non-print servers
$spooler = Get-Service -Name Spooler -ErrorAction SilentlyContinue
if ($spooler -and $spooler.Status -eq 'Running') {
    Stop-Service -Name Spooler -Force
}
Set-Service -Name Spooler -StartupType Disabled

# 2. Enforce Point and Print restriction so only Administrators can install printer drivers
$pnpPath = "HKLM:\SOFTWARE\Policies\Microsoft\Windows NT\Printers\PointAndPrint"
New-Item -Path $pnpPath -Force | Out-Null
Set-ItemProperty -Path $pnpPath -Name "RestrictDriverInstallationToAdministrators" -Type DWord -Value 1

# 3. Verify Microsoft Vulnerable Driver Blocklist & Memory Integrity (HVCI)
Get-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Control\CI\Config" `
    -Name "VulnerableDriverBlocklistEnable" -ErrorAction SilentlyContinue
Get-CimInstance -ClassName Win32_DeviceGuard -Namespace root\Microsoft\DeviceGuard |
    Select-Object SecurityServicesRunning
```

At the Active Directory GPO layer, explicitly redefine **User Rights Assignment -> Load and unload device drivers (`SeLoadDriverPrivilege`)** to `BUILTIN\Administrators` only, removing `Print Operators` across member servers. Pair that with **HVCI (Memory Integrity)** and the **Microsoft Vulnerable Driver Blocklist** so known BYOVD binaries cannot initialize in Ring 0 even if an attacker briefly obtains driver-loading rights.

---

## Blue-Team Detection & Remediation Matrix

Monitoring kernel driver loads outside standard Windows system directories catches BYOVD and `SeLoadDriverPrivilege` abuse reliably in Sysmon/EDR telemetry, especially when correlated with Windows Security `EventID 4673` (`SeLoadDriverPrivilege` use):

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

- **Disable `Spooler` via GPO** on Domain Controllers, file servers, and application workloads that do not host printers.
- **Audit `Print Operators` and `SeLoadDriverPrivilege`** quarterly; never add automation or web service accounts to `Print Operators`.
- **Enforce HVCI + Vulnerable Driver Blocklist** alongside `RestrictDriverInstallationToAdministrators = 1` to block unvetted `.sys` drivers at kernel load time.

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/binary/sui.gif)
