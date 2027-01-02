---
title: "CyberDefenders — Browser Forensics: Triaging Chrome/Edge SQLite Artifacts"
description: "Extracting download chains, Zone.Identifier MOTW tags, and extension manifests — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-07-14"
slug: "cd-browser-forensics-sqlite-history-and-downloads"
category: "Forensics"
series: "blueteam"
seriesOrder: 19
difficulty: "Beginner"
tags: ["cyberdefenders", "forensics", "disk-memory", "threat-hunting"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ Phishing links, malvertising redirects, and malicious browser extensions all leave dense forensic footprints inside Chromium-based browsers. In this beginner-friendly walkthrough of **CyberDefenders — Browser Forensics: Triaging Chrome/Edge SQLite Artifacts**, we'll extract full download redirect chains, decode WebKit timestamps, verify Mark-of-the-Web (MOTW) Alternate Data Streams, and audit extension manifests without missing uncommitted SQLite WAL data.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Profile Layout & Safe SQLite Handling

On Windows, Chrome and Microsoft Edge share nearly identical Chromium profile layouts:
- **Chrome:** `C:\Users\<user>\AppData\Local\Google\Chrome\User Data\Default\`
- **Edge:** `C:\Users\<user>\AppData\Local\Microsoft\Edge\User Data\Default\`

Inside `Default\` (or `Profile 1\`, `Profile 2\`), the key files for initial-access triage are `History` (SQLite), `Preferences` / `Secure Preferences` (JSON), `Login Data` / `Cookies` (SQLite, with sensitive values encrypted via Windows DPAPI + `Local State` AES-GCM key), and `Extensions\<extension_id>\<version>\manifest.json`.

**Crucial forensic rule:** Chromium opens `History` in Write-Ahead Logging (`WAL`) mode. Always copy `History`, `History-wal`, and `History-shm` together into a read-only working folder before running queries. Opening `History` alone without its `-wal` companion can omit the most recent browsing and download entries!

---

## 2. Reconstructing Download Redirect Chains & WebKit Timestamps

Chromium stores timestamps as **microseconds since `1601-01-01 00:00:00 UTC`** (WebKit/Windows FILETIME epoch). Converting them to human-readable UTC inside SQLite only takes subtracting `11644473600` seconds:

```sql
SELECT
    d.id,
    datetime((d.start_time / 1000000) - 11644473600, 'unixepoch') AS start_utc,
    d.target_path,
    d.total_bytes,
    d.danger_type,
    d.interrupt_reason,
    GROUP_CONCAT(c.url, ' -> ') AS redirect_chain,
    d.referrer,
    d.tab_url
FROM downloads d
JOIN downloads_url_chains c ON d.id = c.id
GROUP BY d.id
ORDER BY d.start_time ASC;
```

Look at how clean the investigative picture becomes when `downloads_url_chains` is joined in chain order:

```text
id            : 14
start_utc     : 2026-06-20 08:23:11
target_path   : C:\Users\analyst\Downloads\Invoice_2026_06.iso
total_bytes   : 4829184
danger_type   : 0
redirect_chain: https://docs-portal-example.net/view?id=91 -> https://cdn-dl-example.org/payload/Invoice_2026_06.iso
referrer      : https://mail.example.com/
tab_url       : https://docs-portal-example.net/view?id=91
```

You can also join `visits` and `urls` to inspect the `transition & 0xFF` core transition value (`0` = `LINK`, `1` = `TYPED`, `7` = `FORM_SUBMIT`, `8` = `RELOAD`) to prove whether a user clicked a link or typed a URL manually. Checking `visits.from_visit` lets you walk backward from the download landing page to the exact phishing webmail tab or search query that triggered the chain, while `Preferences` (`download.extensions_to_open` or `profile.exit_type`) reveals auto-open file types and whether the browser closed cleanly.

---

## 3. Verifying `Zone.Identifier` (MOTW) & Malicious Extensions

Even if an intruder clears Chrome's `History` database after dropping a payload, NTFS preserves a **Mark-of-the-Web** Alternate Data Stream (`:Zone.Identifier`) on downloaded files unless explicitly stripped or unpacked by an unpatched archive tool. On Windows, inspect it directly with PowerShell:

```powershell
# Inspect Zone.Identifier Alternate Data Streams across Downloads and Temp
Get-ChildItem "$env:USERPROFILE\Downloads", "$env:TEMP" -File | ForEach-Object {
    $zone = Get-Content -Path $_.FullName -Stream Zone.Identifier -ErrorAction SilentlyContinue
    if ($zone) {
        [PSCustomObject]@{
            File   = $_.Name
            ZoneId = ($zone | Select-String '^ZoneId=').Line
            Host   = ($zone | Select-String '^HostUrl=').Line
            Ref    = ($zone | Select-String '^ReferrerUrl=').Line
        }
    }
} | Format-List
```

`ZoneId=3` confirms the Internet zone, while `HostUrl` and `ReferrerUrl` preserve the exact payload URL and parent page even when `History` is empty. Notice that if an attacker delivers a `.zip` or `.iso` container, the outer archive carries `ZoneId=3`, and modern Windows 11/WinRAR/7-Zip builds propagate that MOTW tag to extracted inner files—making missing `Zone.Identifier` streams on freshly created scripts inside `Downloads` an immediate red flag for custom unpackers.

Next, audit installed browser extensions for over-privileged manifests (`<all_urls>`, `webRequestBlocking`, `cookies`, `nativeMessaging`, or non-store `update_url` values):

```python
import glob, json, os

ext_root = os.path.expandvars(r"%LOCALAPPDATA%\Google\Chrome\User Data\Default\Extensions")
high_risk = {"<all_urls>", "webRequest", "webRequestBlocking", "cookies", "nativeMessaging", "clipboardRead"}

for manifest_path in glob.glob(os.path.join(ext_root, "*", "*", "manifest.json")):
    with open(manifest_path, "r", encoding="utf-8") as fh:
        m = json.load(fh)
    perms = set(m.get("permissions", []) + m.get("host_permissions", []))
    flagged = sorted(perms & high_risk)
    if flagged or "clients2.google.com" not in m.get("update_url", "clients2.google.com"):
        print(f"{m.get('name')} ({m.get('version')}) -> risk={flagged} update_url={m.get('update_url')}")
```

---

## 4. Browser Hardening Takeaways

- **Preserve WAL pairs during collection:** Collect `History`, `History-wal`, and `History-shm` together (or use KAPE / raw NTFS extraction) so active-session artifacts aren't lost.
- **Enforce extension allow-lists via GPO/MDM:** Block sideloaded extensions (`ExtensionInstallBlocklist = *` with explicit `ExtensionInstallAllowlist` IDs) to stop rogue info-stealer extensions.
- **Enable Enhanced Safe Browsing & SmartScreen:** Pair browser download protection with `BlockDangerousDownloads` and Windows Defender Attack Surface Reduction rules blocking executable/script launches from `Downloads` and archive mounts (`.iso`, `.vhd`).

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)
