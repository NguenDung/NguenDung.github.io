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
readingTime: 4
---

Halloo — **SuiiKawaii** here! 💙✨ Today we're examining **Hack The Box — Auditing SYSVOL & Eliminating Legacy GPP Passwords**, unpacking the cryptography behind `cpassword`, why `SYSVOL` remains a classic Active Directory credential leak vector, and how **Windows LAPS** eliminates static local administrator reuse.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Why Legacy Group Policy Preferences Still Bite

Group Policy Preferences (**GPP**) introduced XML-based policy items in Windows Server 2008 so administrators could push local user accounts, scheduled tasks, mapped drives, and printer configs across domain-joined hosts. Because every domain-joined machine needs to fetch GPOs at boot and user logon, the `\\<DOMAIN>\SYSVOL` share grants **Read** access to all `Authenticated Users` by design.

That design collided fatally with credential storage. When an administrator set a local account password inside GPP, the Group Policy Management Console encrypted the password into a `cpassword` XML attribute inside `SYSVOL`. Although Microsoft patched the UI with **MS14-025** in May 2014 to stop admins from creating new `cpassword` entries, the patch did **not** retroactively purge existing XML files from `SYSVOL`—meaning forgotten GPOs from years ago still surface in AD audits and HTB labs today.

---

## Cryptographic Breakdown of `cpassword`

From a cryptography standpoint, GPP `cpassword` is a textbook example of **broken key management** undermining a strong primitive (AES-256):

1. **Publicly documented static key:** Microsoft published the 32-byte AES-256 key directly inside the `[MS-GPPREF]` protocol specification (`4e 99 06 e8 fc b6 6c c9 fa f4 93 10 62 0f fe e8 f4 96 e8 06 cc 05 79 90 20 9b 09 a4 33 b6 6c 1b`).
2. **All-zero static IV:** Every `cpassword` value uses a fixed 16-byte zero initialization vector (`0x00 * 16`) in AES-256-CBC mode, removing semantic security.
3. **Unauthenticated ciphertext:** No HMAC or AEAD tag protects integrity, and the Base64 string omits trailing `=` padding, which decoders must restore before base64-decoding.

Here is what an orphaned `Groups.xml` entry inside `SYSVOL\Policies\{GUID}\Machine\Preferences\Groups\` looks like:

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

Because the key is constant across every Active Directory forest on Earth, any domain user who can read the XML file can reverse the UTF-16LE plaintext immediately. The Python snippet below demonstrates this exact flaw on a synthetic lab string using `cryptography`:

```python
import base64
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.primitives import padding

# Public 32-byte key from Microsoft [MS-GPPREF] documentation (lab verification only)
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

---

## Auditing SYSVOL Read-Only & Inspecting XML Artifacts

During a blue-team review, never stop at `cpassword`. Legacy environments frequently store plaintext passwords inside `.bat`, `.ps1`, `.vbs`, and `.ini` logon scripts under `SYSVOL\scripts` as well. Run a non-destructive read-only sweep from a domain-joined workstation:

```powershell
# 1. Locate any legacy GPP XML files still containing cpassword
$sysvolPath = "\\$env:USERDNSDOMAIN\SYSVOL\$env:USERDNSDOMAIN"
Get-ChildItem -Path "$sysvolPath\Policies" -Recurse -Filter *.xml -ErrorAction SilentlyContinue |
    Select-String -Pattern 'cpassword\s*=' |
    Select-Object Path, LineNumber

# 2. Sweep SYSVOL scripts for hardcoded credential patterns
Get-ChildItem -Path "$sysvolPath\scripts" -Recurse -Include *.bat,*.cmd,*.ps1,*.vbs -ErrorAction SilentlyContinue |
    Select-String -Pattern '(password|passwd|net use .* /user:|ConvertTo-SecureString)' -CaseSensitive:$false |
    Select-Object Path, LineNumber, Line
```

---

## Migrating to Windows LAPS & Credential Hygiene

Deleting the XML files is only half the fix—you must also break the **shared local administrator password** model that motivated GPP in the first place. Modern **Windows LAPS** (built natively into Windows 11, Windows 10 22H2+, and Windows Server 2019+/2025) solves this cleanly:

- Every endpoint generates a unique, high-entropy local administrator password on a defined rotation schedule.
- Passwords can be encrypted directly in Active Directory (`msLAPS-EncryptedPassword`) using CNG/DPAPI so only authorized security groups can decrypt them.
- Password history and DSRM rotation are natively supported without third-party agents.

Verify LAPS deployment and ACL hygiene across your domain OUs:

```powershell
# Check which computer objects have populated Windows LAPS attributes
Get-ADComputer -Filter * -Properties msLAPS-PasswordExpirationTime, msLAPS-EncryptedPassword |
    Select-Object Name,
        @{N='LapsConfigured';E={$null -ne $_.'msLAPS-PasswordExpirationTime'}} |
    Where-Object { -not $_.LapsConfigured }
```

---

## Remediation Checklist

- **Purge orphaned GPP XMLs:** Remove `Groups.xml`, `Services.xml`, `Scheduledtasks.xml`, `DataSources.xml`, and `Drives.xml` items containing `cpassword`, then verify replication across all Domain Controllers.
- **Rotate exposed accounts:** Reset any local administrator or service account password that ever appeared in `SYSVOL`—even if the GPO was unlinked years ago, backups or DFSR conflict folders (`ConflictAndDeleted`) may still hold copies.
- **Enforce Windows LAPS:** Deploy encrypted AD-backed Windows LAPS with strict read ACLs (`Set-LapsADReadPasswordPermission`) limited to Tier-1 helpdesk/IR principals.
- **Monitor SYSVOL enumeration:** Alert on bulk `SYSVOL` reads (`Event ID 5145`) from non-administrative endpoints targeting `*.xml` under `Policies\`.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/utumno/sui.gif)
