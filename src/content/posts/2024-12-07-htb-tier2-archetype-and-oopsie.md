---
title: "Hack The Box Tier 2 — Archetype & Oopsie (Service & IDOR Auditing)"
description: "HTB Starting Point Tier 2 walkthrough notes for Archetype and Oopsie: auditing backup configs, least-privilege MSSQL accounts, IDOR cookie checks, and relative PATH hygiene."
pubDate: "2025-02-19"
slug: "htb-tier2-archetype-and-oopsie"
category: "Web"
series: "hackthebox"
seriesOrder: 3
difficulty: "Intermediate"
tags: ["hackthebox", "web", "cookies-sessions", "auth-bypass", "priv-esc", "idor"]
officialUrl: "https://app.hackthebox.com/starting-point"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ Hack The Box Starting Point Tier 2 steps up from single-misconfiguration boxes into realistic multi-stage chains. **Archetype** and **Oopsie** pair classic service-layer exposure—cleartext database configs on SMB, over-privileged MSSQL logins, and unquoted/relative `PATH` lookups—with web application authorization flaws like predictable IDOR parameters and unsigned role cookies.

![Suisei Sparkle](/assets/images/picoctf/suisei-1.gif)

## Auditing Multi-Stage Trust Chains in Tier 2

Single bugs rarely bring down an environment on their own; incidents happen when small oversights link across tiers. In **Archetype**, an exposed network share leaks a credential that becomes dangerous because SQL Server runs with `sysadmin` rights and `xp_cmdshell` enabled. In **Oopsie**, an unauthenticated upload or admin view is gated only by client-editable cookies and sequential user IDs, then compounded on the host by a privileged binary invoking an unqualified command name.

Treating both boxes as architecture audits reveals two clear security boundaries: **infrastructure credential/service isolation** and **server-side web authorization**.

## Archetype: SMB Config Exposure & Over-Privileged SQL Services

During enumeration of Archetype, an anonymous or guest-accessible SMB `backups` share exposes an SSIS package configuration file (`prod.dtsConfig`). Leaving deployment XML artifacts on general file shares is a common operational anti-pattern when CI pipelines archive build outputs without secret scrubbing:

```xml
<DTSConfiguration>
  <Configuration ConfiguredType="Property" Path="\Package.Connections[Destination].Properties[ConnectionString]" ValueType="String">
    <ConfiguredValue>Data Source=.;User ID=ARCHETYPE\sql_svc;Password=REDACTED_LAB_SECRET;Initial Catalog=Catalog;Provider=SQLNCLI10.1;</ConfiguredValue>
  </Configuration>
</DTSConfiguration>
```

On its own, a read-only database credential limits blast radius to the `Catalog` database. The escalation risk appears when `ARCHETYPE\sql_svc` belongs to the `sysadmin` fixed server role and `xp_cmdshell` is active—turning SQL access into OS command execution under the SQL service account.

In an authorized SQL Server security review, check both settings directly and disable `xp_cmdshell` unless an explicitly signed proxy job requires it:

```sql
-- Audit xp_cmdshell status and sysadmin role membership
SELECT name, value_in_use
FROM sys.configurations
WHERE name IN ('show advanced options', 'xp_cmdshell');

SELECT m.name AS login_name, r.name AS server_role
FROM sys.server_role_members srm
JOIN sys.server_principals r ON srm.role_principal_id = r.principal_id
JOIN sys.server_principals m ON srm.member_principal_id = m.principal_id
WHERE r.name = 'sysadmin';

-- Hardening: disable xp_cmdshell and drop unnecessary sysadmin membership
EXEC sp_configure 'show advanced options', 1; RECONFIGURE;
EXEC sp_configure 'xp_cmdshell', 0; RECONFIGURE;
```

Always pair this with least-privilege Windows service accounts (gMSA) and move connection secrets out of `.dtsConfig` XML files into Windows Credential Manager, Azure Key Vault, or environment-injected secret stores.

## Oopsie: Broken Object-Level Authorization & Unsigned Cookies

Oopsie shifts the focus to a PHP web application where `/cdn-cgi/login/admin.php` manages account records and file uploads. Inspecting traffic shows two independent authorization failures in the same controller:

```http
GET /cdn-cgi/login/admin.php?content=accounts&id=1 HTTP/1.1
Host: oopsie.htb.local
Cookie: user=34322; role=guest

HTTP/1.1 200 OK
Content-Type: text/html; charset=UTF-8

<tr><td>1</td><td>admin</td><td>admin@megacorp.htb</td></tr>
```

1. **Insecure Direct Object Reference (IDOR):** Passing `id=1` returns another user's account ID (`34322`) and email without checking whether the authenticated session owns `id=1` or holds an admin role.
2. **Client-Trusted Role Cookies:** Sending `role=admin` alongside the discovered `user=34322` satisfies the upload panel's privilege check because the server reads raw cookie attributes rather than a server-side session store or HMAC-signed token.

Fixing both requires keeping authorization state on the server (or inside a verified HMAC/AEAD token) and enforcing ownership checks on every query:

```php
<?php
session_start();

if (empty($_SESSION['user_id']) || $_SESSION['role'] !== 'admin') {
    http_response_code(403);
    exit('Forbidden: administrative session required.');
}

// Enforce object-level check for non-admin account endpoints
$requestedId = filter_input(INPUT_GET, 'id', FILTER_VALIDATE_INT);
if (!$requestedId || ($requestedId !== $_SESSION['user_id'] && $_SESSION['role'] !== 'admin')) {
    http_response_code(403);
    exit('Forbidden: cannot access another account record.');
}
```

## Relative PATH Resolution & Service Binary Hygiene

Once inside Oopsie, a setuid helper binary (`bugtracker`) demonstrates another recurring Unix privilege-escalation pattern: invoking `cat` without an absolute path (`/bin/cat`). When a privileged binary calls `system("cat ...")` or `popen("cat ...")`, it relies on the caller's `PATH` environment variable. Any user who can place a writable directory ahead of `/usr/bin` in `PATH` controls what executes with elevated EUID.

Defensive remediation is straightforward:
- Replace shell-invoking `system()` calls in setuid/privileged binaries with `execve("/bin/cat", ...)` or native file-descriptor reads (`open()` + `read()`).
- Sanitize `PATH` explicitly (`setenv("PATH", "/usr/bin:/bin", 1)`) or drop `setuid` bits entirely in favor of scoped `sudo` rules or Linux capabilities.

## Remediation Matrix for Infrastructure & App Teams

- **Network Shares:** Restrict SMB shares by AD group, disable guest access, and run automated secret scanners against `.dtsConfig`, `.env`, and `.bak` files.
- **Database Tier:** Remove application logins from `sysadmin`, keep `xp_cmdshell` set to `0`, and disable `CLR` / `Ole Automation` unless explicitly audited.
- **Web Authorization:** Replace raw `role` / `user` cookies with random opaque session IDs backed by server-side storage and enforce RBAC + object ownership checks on every route.
- **Host Binaries:** Audit `find / -perm -4000 2>/dev/null` during image builds to eliminate unnecessary setuid wrappers and relative-path `system()` calls.

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/automation/sui.gif)
