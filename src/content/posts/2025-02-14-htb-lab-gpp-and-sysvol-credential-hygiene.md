---
title: "Hack The Box — Auditing SYSVOL & Eliminating Legacy GPP Passwords"
description: "Why legacy Group Policy Preferences (cpassword) stored decryptable keys in SYSVOL and how LAPS replaces static local administrator passwords cleanly."
pubDate: "2025-04-15"
slug: "htb-lab-gpp-and-sysvol-credential-hygiene"
category: "Crypto"
series: "hackthebox"
seriesOrder: 8
difficulty: "Intermediate"
tags: ["hackthebox", "active-directory", "crypto", "aes", "blue-team", "windows-logs"]
featured: false
comments: true
readingTime: 6
---

Few Windows design flaws aged as poorly as storing AES-256-encrypted passwords inside a world-readable domain share using a key published right inside the protocol specification. Group Policy Preferences (**GPP**) stopped accepting new `cpassword` entries after Microsoft shipped **MS14-025** in May 2014, yet that update never scrubbed existing XML files already sitting in `SYSVOL`. More than a decade later, unlinked GPOs, stale `SYSVOL` backups, and DFSR conflict folders still turn up in Active Directory assessments and Hack The Box labs.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Why `SYSVOL` Must Stay Readable—and Where GPP Collided

Every domain-joined Windows host pulls Group Policy Objects at startup and periodic background refresh (`gpupdate`). During machine boot, the Group Policy Client service (`gpsvc`) authenticates over SMBv2/v3 using the computer account's Kerberos ticket and reads policy manifests before any user logs on. Because every workstation and standard domain user needs to evaluate applicable policies, `\\<DOMAIN>\SYSVOL` grants **Read** access to `Authenticated Users` by architecture—meaning trying to "fix" GPP leaks by stripping Read permissions off `SYSVOL` itself will break domain policy processing across your fleet.

```text
Domain Controller (SYSVOL\Policies\{GPO-GUID}\Machine\Preferences\Groups\Groups.xml)
   │
   ├── Read ACL: Authenticated Users (required for GPO evaluation)
   │
   ▼  Any domain user reads cpassword="j1UWhYQHh8a9..."
+-------------------------------------------------------------------+
| Base64 (unpadded) --> AES-256-CBC (Static Key, Zero IV)           |
|                   --> PKCS#7 Unpad --> UTF-16LE Plaintext         |
+-------------------------------------------------------------------+
   │
   ▼  Identical local admin password reused across every workstation
Lateral movement across all domain endpoints in the OU
```

When administrators configured a local user, scheduled task, mapped drive, or service account via GPP in Windows Server 2008/2012, the Group Policy Management Console wrote the password into a `cpassword` attribute inside XML files such as `Groups.xml`, `Services.xml`, `Scheduledtasks.xml`, `DataSources.xml`, `Printers.xml`, or `Drives.xml`.

---

## Cryptographic Autopsy of `cpassword` (`[MS-GPPREF]`)

From a cryptographic engineering perspective, `cpassword` is a textbook demonstration that **AES-256 offers zero confidentiality when key management and IV uniqueness are broken**:

1. **Public static key:** Microsoft documented the exact 32-byte AES-256 key in section 2.2.1.1.4 of `[MS-GPPREF]` (`4e 99 06 e8 fc b6 6c c9 fa f4 93 10 62 0f fe e8 f4 96 e8 06 cc 05 79 90 20 9b 09 a4 33 b6 6c 1b`). Because every Active Directory forest used the same hardcoded key, there is no per-domain or per-GPO secret.
2. **All-zero static IV:** Encryption ran in AES-256-CBC mode with a fixed 16-byte null IV (`0x00 * 16`). In CBC mode, the first ciphertext block is computed as $C_1 = E_K(P_1 \oplus IV)$, which simplifies to $E_K(P_1)$ when the IV is all zeros. Even without the public key, two GPOs sharing the same 8-character UTF-16LE password prefix emit identical leading ciphertext blocks—violating semantic security and exposing password reuse immediately.
3. **Unauthenticated, unpadded Base64:** No HMAC or AEAD tag validates integrity, and GPP strips trailing `=` padding characters before saving the Base64 string into XML. Meanwhile, encoding the plaintext as `UTF-16LE` doubles its byte length (a 10-character ASCII password becomes 20 bytes, spanning two 16-byte AES blocks with 12 bytes of `0x0c` PKCS#7 padding).

Here is the structure of a legacy `Groups.xml` artifact inside `SYSVOL`:

```xml
<?xml version="1.0" encoding="utf-8"?>
<Groups clsid="{3125E937-EB16-4b4c-9934-544FC6D24D26}">
  <User clsid="{DF5F1855-51E5-4d24-8B1A-D9BDE9867987}"
        name="LocalOpsAdmin" image="2" changed="2013-11-04 09:42:18"
        uid="{8A1C3F20-124B-4F31-9B10-8C62B0C17E09}">
    <Properties action="U" newName="" fullName="Local Ops"
                description="Legacy workstation admin"
                cpassword="j1UWhYQHh8a9..." userName="LocalOpsAdmin"/>
  </User>
</Groups>
```

Decoding `cpassword` requires restoring the missing `=` padding to a multiple of 4 bytes, running AES-256-CBC with the 16-byte null IV, stripping PKCS#7 padding, and decoding the resulting bytes as `UTF-16LE` (Windows wide-character string encoding):

```python
import base64
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.primitives import padding

# Public 32-byte key from Microsoft [MS-GPPREF] specification (lab verification only)
GPP_KEY = bytes.fromhex(
    "4e9906e8fcb66cc9faf49310620ffee8f496e806cc057990209b09a433b66c1b"
)

def decrypt_gpp_cpassword(cpassword: str) -> str:
    padded_b64 = cpassword + "=" * (-len(cpassword) % 4)
    ciphertext = base64.b64decode(padded_b64)
    cipher = Cipher(algorithms.AES(GPP_KEY), modes.CBC(b"\x00" * 16))
    decryptor = cipher.decryptor()
    raw = decryptor.update(ciphertext) + decryptor.finalize()
    unpadder = padding.PKCS7(128).unpadder()
    plaintext = unpadder.update(raw) + unpadder.finalize()
    return plaintext.decode("utf-16-le")
```

Notice a subtle edge case in real audits: `cpassword=""` (empty string) can appear in `Groups.xml` when an admin changed an account's description without setting a password. Always filter out empty attributes before passing values to a decoder.

---

## Auditing `SYSVOL` Beyond `cpassword`

A complete blue-team sweep checks both `Policies\` XML files and legacy logon scripts under `SYSVOL\scripts\`, where admins frequently left `net use` commands or encoded PowerShell credentials. Also watch out for **unlinked GPOs**: unlinking a GPO in GPMC removes its OU link, **not** its folder under `SYSVOL\Policies\{GUID}`—every authenticated user can still read it!

```powershell
$domain = $env:USERDNSDOMAIN
$sysvolPath = "\\$domain\SYSVOL\$domain"

# 1. Sweep all GPO XMLs (including unlinked GUID folders) for non-empty cpassword
Get-ChildItem -Path "$sysvolPath\Policies" -Recurse -Filter *.xml -ErrorAction SilentlyContinue |
    Select-String -Pattern 'cpassword\s*=\s*"[^"]+"' |
    Select-Object Path, LineNumber

# 2. Check legacy logon scripts for hardcoded secrets or net use credentials
Get-ChildItem -Path "$sysvolPath\scripts" -Recurse -Include *.bat,*.cmd,*.ps1,*.vbs -ErrorAction SilentlyContinue |
    Select-String -Pattern '(password|passwd|net use .* /user:|ConvertTo-SecureString)' -CaseSensitive:$false |
    Select-Object Path, LineNumber, Line
```

On the domain controller itself, also inspect `C:\Windows\SYSVOL\domain\DfsrPrivate\ConflictAndDeleted` if DFSR replication conflicts ever occurred; old XML copies can linger there outside normal GPO cleanup. Likewise, check legacy offline domain backups and configuration-management repositories, since teams sometimes exported GPO XML backups into Git or shared IT file servers before deleting them from live `SYSVOL`.

---

## Replacing Static Local Admins with Encrypted Windows LAPS

Deleting orphaned XML files removes the leak, yet leaves the underlying operational problem unresolved: sharing one local administrator password across hundreds of endpoints. Native **Windows LAPS** (built into Windows 11, Windows 10 22H2+, and Windows Server 2019+/2025) replaces static credentials with per-host, automatically rotated passwords stored safely in Active Directory.

Unlike legacy Microsoft LAPS—which wrote passwords into the cleartext `ms-Mcs-AdmPwd` LDAP attribute and forced admins to audit every OU for inherited `All Extended Rights` grants held by `Account Operators` or over-privileged helpdesk groups—modern Windows LAPS supports **AD password encryption** (`msLAPS-EncryptedPassword`) backed by CNG/DPAPI-NG. With encryption enabled, only the explicitly authorized security principal (a dedicated Tier-0/Tier-1 recovery group) can decrypt the password blob, while password history (`msLAPS-EncryptedPasswordHistory`) and automatic DSRM rotation on Domain Controllers work natively without third-party agents.

Audit LAPS coverage and read-permission ACLs across computer OUs before retiring old GPP accounts:

```powershell
# Identify domain computers lacking Windows LAPS enrollment
Get-ADComputer -Filter * -Properties msLAPS-PasswordExpirationTime, msLAPS-EncryptedPassword |
    Select-Object Name,
        @{N='LapsEncrypted';E={$null -ne $_.'msLAPS-EncryptedPassword'}},
        @{N='Expiration';E={$_.'msLAPS-PasswordExpirationTime'}} |
    Where-Object { -not $_.LapsEncrypted }

# Verify which principals hold LAPS decryption rights on a target OU
Find-LapsADExtendedRights -Identity "OU=Workstations,DC=corp,DC=local"
```

---

## Hardening & Detection Playbook

- **Purge every `cpassword` XML and verify replication:** Delete legacy `Groups.xml`, `Services.xml`, `Scheduledtasks.xml`, `DataSources.xml`, and `Drives.xml` items, then verify clean DFSR sync across all Domain Controllers (`dfsrdiag pollad`).
- **Rotate any exposed credential:** Assume any password that ever touched `SYSVOL` is compromised, even if the GPO was unlinked years ago; reset both local accounts and any domain service accounts found in scripts.
- **Monitor `SYSVOL` enumeration and LAPS reads:** Enable Advanced Audit Policy **Audit File Share** (`Event ID 5145`) on Domain Controllers and alert when non-GPO clients or unprivileged endpoints enumerate `*.xml` across multiple `{GUID}` folders in `SYSVOL\Policies\`, as well as unauthorized reads (`Event ID 4662`) targeting `msLAPS-EncryptedPassword`. Correlating anomalous `SYSVOL` share reads with subsequent SMB admin-share logins (`ADMIN$` / `C$`) catches post-exploitation lateral movement early.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/utumno/sui.gif)
