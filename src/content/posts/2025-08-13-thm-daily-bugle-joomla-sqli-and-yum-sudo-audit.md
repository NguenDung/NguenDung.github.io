---
title: "TryHackMe — Daily Bugle: CMS Patching & Removing Passwordless yum Sudo"
description: "Monitoring CMS CVEs and prohibiting interactive package-manager sudo grants — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-09-13"
slug: "thm-daily-bugle-joomla-sqli-and-yum-sudo-audit"
category: "Web"
series: "tryhackme"
seriesOrder: 20
difficulty: "Intermediate"
tags: ["tryhackme", "web", "sql-injection", "priv-esc"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ In **TryHackMe — Daily Bugle**, a single unpatched Joomla! instance chains cleanly into full system compromise because of two classic operational oversights: delaying CMS security updates and handing a non-root user passwordless `sudo` access to `yum`. Let's unpack both layers from root cause to remediation.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Engagement Context: Joomla! 3.7.0 to Root

Daily Bugle models a realistic news-portal deployment running **Joomla! 3.7.0** on Apache/PHP with a local MySQL/MariaDB backend. Even without exposed admin credentials at the start, an unauthenticated vulnerability in Joomla's core `com_fields` component (**CVE-2017-8917**) leaks the administrator's bcrypt hash from `#__users`. From there, password reuse on SSH and an overly permissive `/etc/sudoers` rule for `/usr/bin/yum` turn a web foothold into `root`.

Each stage reinforces the same lesson: perimeter CVEs, credential hygiene, and host privilege boundaries are linked links in a single chain.

---

## Safe Lab Fingerprinting & Credential Reuse Audit

In authorized assessments and patch audits, you do not need noisy scanners to confirm whether a Joomla! deployment is running a vulnerable release. Joomla often leaves version metadata in `administrator/manifests/files/joomla.xml` or `language/en-GB/en-GB.xml`:

```bash
$ curl -sS http://10.10.x.x/administrator/manifests/files/joomla.xml | grep -E "<version>|<creationDate>"
    <version>3.7.0</version>
    <creationDate>April 2017</creationDate>
```

Seeing `3.7.0` immediately flags **CVE-2017-8917**, which shipped in May 2017's 3.7.1 security release. Equally important during post-incident review: never allow CMS database credentials in `configuration.php` (`public $password`) or portal admin passwords to overlap with local OS user passwords (`jjameson`), because read-only SQLi or config disclosure turns web compromise into SSH access.

---

## Root Cause: CVE-2017-8917 (com_fields SQLi)

Why was Joomla! 3.7.0 vulnerable on a public route (`option=com_fields&view=fields&layout=modal`)? The `FieldsModelFields` list model accepted `list[fullordering]` directly from user input without checking whether the column and direction matched an allowlist before interpolating into `ORDER BY`:

```php
// Vulnerable pattern (conceptual equivalent of pre-3.7.1 behavior):
// User-controlled ordering string passed into query->order() without allowlisting
$fullOrdering = $app->input->get('list', [], 'array')['fullordering'] ?? 'a.id ASC';
$query->order($fullOrdering);

// Hardened pattern (Joomla 3.7.1+): validate against filter_fields allowlist
$allowedCols = ['a.id', 'a.title', 'a.ordering', 'a.state'];
[$col, $dir] = array_pad(explode(' ', trim($fullOrdering), 2), 2, 'ASC');

if (!in_array($col, $allowedCols, true)) {
    $col = 'a.id';
}
$dir = strtoupper($dir) === 'DESC' ? 'DESC' : 'ASC';
$query->order($db->quoteName($col) . ' ' . $dir);
```

Prepared statements (`?` placeholders) cannot parameterize SQL identifiers like `ORDER BY` columns or sort directions. When frameworks skip strict allowlist validation on sort parameters, attackers inject SQL subqueries inside `ORDER BY` (commonly surfaced via error-based `EXTRACTVALUE` / `UPDATEXML` behavior in MySQL), allowing unauthenticated reads of `#__users` password hashes and active `#__session` rows.

---

## Why Passwordless yum in sudoers Means Full Root

Once inside the host as a regular user, running `sudo -l` reveals the second fatal misconfiguration:

```bash
$ sudo -l
Matching Defaults entries for jjameson on dailybugle:
    !visiblepw, env_reset, env_keep="COLORS DISPLAY HOSTNAME HISTSIZE KDEDIR LS_COLORS",
    always_set_home, match_group_by_gid, always_query_group_name

User jjameson may run the following commands on dailybugle:
    (ALL) NOPASSWD: /usr/bin/yum
```

Granting `sudo` to a package manager like `yum`, `dnf`, `apt`, or `rpm` is functionally equivalent to granting `(ALL) NOPASSWD: ALL`. `yum` executes RPM `%pre`/`%post` scriptlets as `root` when installing a local `.rpm` package, and it also supports loading custom Python plugins via `--setopt=pluginpath=...` or custom `yum.conf` files (`-c`). No wrapper script or flag restriction around interactive `yum` is safe unless package signing (`gpgcheck=1` + `localpkg_gpgcheck=1`) and configuration paths are completely locked down—and even then, operators should never have interactive `sudo yum`.

---

## Remediation & Patch Verification

To break this entire attack path cleanly in production:

```bash
# 1. Remove interactive yum from sudoers and validate syntax
sudo visudo -c -f /etc/sudoers

# 2. Enforce GPG verification on all packages, including local RPMs
grep -E "^(gpgcheck|localpkg_gpgcheck)=" /etc/yum.conf
# Expected:
# gpgcheck=1
# localpkg_gpgcheck=1

# 3. Replace ad-hoc sudo patching with unattended security updates
sudo systemctl enable --now yum-cron
```

- **Patch CMS core & plugins aggressively:** Subscribe to Joomla! Security Announcements, restrict `/administrator/` by VPN or IP allowlist, and remove `joomla.xml` version exposure if not needed.
- **Eliminate credential reuse:** Use a dedicated, least-privilege MySQL user for `configuration.php` and enforce key-only SSH (`PasswordAuthentication no`).
- **Audit `sudoers` regularly:** Treat any package manager, editor, or interpreter (`yum`, `apt`, `vim`, `python3`) with `NOPASSWD` as a critical root escalation finding.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/protections/sui.gif)
