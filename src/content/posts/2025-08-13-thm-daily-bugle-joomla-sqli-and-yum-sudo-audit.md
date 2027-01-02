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
readingTime: 5
---

CMS patches often stall for mundane reasons: an editorial team freezes Joomla! on `3.7.0` because custom plugins look fragile, and nobody schedules the maintenance window. In **TryHackMe — Daily Bugle**, that freeze leaves a single unparameterized `ORDER BY` parameter exposed on a public route—and once the admin hash cracks and turns out to match a local SSH password, an old `NOPASSWD: /usr/bin/yum` shortcut in `/etc/sudoers` finishes the job to `root`.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Mapping the Attack Chain: Web Foothold to Root

Daily Bugle models a realistic Apache/PHP + MariaDB portal where three separate operational gaps interlock into one clean compromise chain:

```text
[Public HTTP: option=com_fields&view=fields&layout=modal]
        |  list[fullordering] SQLi (CVE-2017-8917)
        v
[MariaDB #__users bcrypt hash + configuration.php secrets]
        |  Offline crack + password reuse on SSH (jjameson)
        v
[Unprivileged Shell -> sudo -l]
        |  (ALL) NOPASSWD: /usr/bin/yum
        v
[RPM %post scriptlet / custom yum plugin -> root]
```

Breaking any one link—patching `3.7.0`, separating CMS and OS passwords, or removing interactive package-manager `sudo`—stops the full escalation path.

---

## Quietly Auditing Joomla! Versions and Credential Hygiene

During an authorized patch audit, you rarely need noisy vulnerability scanners to identify an out-of-date Joomla! core. Default installations serve static manifest files under `administrator/manifests/files/joomla.xml` and `language/en-GB/en-GB.xml` directly over HTTP:

```bash
$ curl -sS http://10.10.x.x/administrator/manifests/files/joomla.xml | grep -E "<version>|<creationDate>"
    <version>3.7.0</version>
    <creationDate>April 2017</creationDate>
```

Seeing `3.7.0` flags **CVE-2017-8917**, patched in the May 2017 `3.7.1` release. Removing or restricting `joomla.xml` reduces passive reconnaissance noise, though it never substitutes for patching.

Equally critical on the post-incident checklist is checking credential separation. Joomla stores database credentials in `configuration.php` (`public $user`, `public $password`) and user hashes in `#__users` (using PHP's `$2y$` bcrypt format). If an admin reuses their portal password for a local Linux shell account (`jjameson`), or picks a weak dictionary password that cracks quickly offline even under bcrypt cost `10`, a database read-only SQL injection immediately becomes SSH access. Even worse, if `configuration.php` is accidentally exposed via an archive backup like `configuration.php.bak` or an LFI primitive, reusing that MySQL password across SSH or SFTP lets an attacker skip hash cracking altogether.

---

## Why Prepared Statements Don't Save `ORDER BY` (CVE-2017-8917)

Why did a modern PHP framework like Joomla! `3.7.0` still ship an unauthenticated SQL injection in `com_fields`? The bug sits in `FieldsModelFields` (`administrator/components/com_fields/models/fields.php`), where Joomla's MVC `JModelList::getListQuery()` mechanism accepted `list[fullordering]` on the public modal route (`option=com_fields&view=fields&layout=modal`) and interpolated it straight into `$query->order()` without validating the column name against `$this->filter_fields`.

Prepared statements (`?` placeholders) cannot parameterize SQL identifiers such as column names, table names, or `ASC`/`DESC` keywords. In MySQL/MariaDB, a bound parameter in `ORDER BY ?` is treated as a constant string literal—sorting every row by the same constant value instead of a column. Because developers *must* assemble `ORDER BY` clauses dynamically, skipping an explicit column allowlist opens direct SQL injection:

```php
// Vulnerable pattern (pre-3.7.1 behavior):
// User-controlled list[fullordering] passed directly into ORDER BY
$fullOrdering = $app->input->get('list', [], 'array')['fullordering'] ?? 'a.id ASC';
$query->order($fullOrdering);

// Hardened pattern (Joomla 3.7.1+): strict allowlist + direction normalization
$allowedCols = ['a.id', 'a.title', 'a.ordering', 'a.state'];
[$col, $dir] = array_pad(explode(' ', trim($fullOrdering), 2), 2, 'ASC');

if (!in_array($col, $allowedCols, true)) {
    $col = 'a.id';
}
$dir = strtoupper($dir) === 'DESC' ? 'DESC' : 'ASC';
$query->order($db->quoteName($col) . ' ' . $dir);
```

When `list[fullordering]` goes unvalidated, an attacker injects an error-based expression inside `ORDER BY`—such as MySQL's `EXTRACTVALUE(1, CONCAT(0x7e, (SELECT ...)))` or `UPDATEXML()`. Because MariaDB/MySQL evaluates that `ORDER BY` expression on the first matching row to compute a sort key, the XML function fails with an `XPATH syntax error` containing the query result directly inside the HTTP `500` response (especially whenever Joomla! error reporting or debug mode is left enabled). Even when error display is suppressed, an attacker can switch to boolean or time-based `IF(..., SLEEP(5), 0)` payloads inside `ORDER BY` to extract rows byte-by-byte. Note two practical nuances in the fix: `EXTRACTVALUE()` truncates output at `32` characters, so extracting a full 60-character `$2y$10$...` bcrypt hash requires `SUBSTRING()` chunking across sequential requests; and the `true` third argument in `in_array($col, $allowedCols, true)` enforces strict type comparison so PHP type-juggling cannot slip unexpected values past the allowlist.

---

## Why Restricting `yum` or `dnf` Flags in `sudoers` Usually Fails

After pivoting to SSH, `sudo -l` exposes the host's second fatal misconfiguration:

```bash
$ sudo -l
Matching Defaults entries for jjameson on dailybugle:
    !visiblepw, env_reset, env_keep="COLORS DISPLAY HOSTNAME HISTSIZE KDEDIR LS_COLORS",
    always_set_home, match_group_by_gid, always_query_group_name

User jjameson may run the following commands on dailybugle:
    (ALL) NOPASSWD: /usr/bin/yum
```

Handing a non-root user `sudo` access to `yum`, `dnf`, `apt`, or `rpm` is functionally identical to granting `(ALL) NOPASSWD: ALL`. Under the hood, two distinct mechanisms hand over `root`:

1. **RPM Scriptlets (`%pre` / `%post`):** Installing a local `.rpm` package (`yum localinstall` or `yum install /tmp/pkg.rpm`) runs embedded shell scriptlets inside that package as `root`.
2. **Custom Configs & Python Plugins:** Even if an admin sets `localpkg_gpgcheck=1` in `/etc/yum.conf`, `yum -c /tmp/evil.conf` overrides the main config file, and `--setopt=pluginpath=/tmp/plugins` makes `yum` import arbitrary Python modules directly inside the privileged `root` process.

Teams sometimes try to salvage this with wildcard rules like `NOPASSWD: /usr/bin/yum update *` or `Defaults!YUM NOEXEC`. Both fail: wildcard arguments still allow `--setopt=pluginpath=...` or local `.rpm` paths, and `NOEXEC` (which uses `LD_PRELOAD` to intercept `execve()` in child processes) does not stop `yum` from importing and executing malicious Python code inside its own interpreter. Furthermore, `sudo -l` merges `/etc/sudoers` with every drop-in under `/etc/sudoers.d/*` in order—so a forgotten legacy file under `/etc/sudoers.d/` using last-match-wins semantics can silently re-grant `NOPASSWD` even after `/etc/sudoers` looks clean.

---

## Production Hardening & Detection Signals

Eliminate the entire chain across application, identity, and host layers:

```bash
# 1. Remove interactive yum from sudoers and validate syntax
sudo visudo -c -f /etc/sudoers

# 2. Enforce GPG signature checks on both repo and local RPMs
grep -E "^(gpgcheck|localpkg_gpgcheck)=" /etc/yum.conf
# Expected:
# gpgcheck=1
# localpkg_gpgcheck=1

# 3. Replace manual sudo patching with unattended security updates
sudo systemctl enable --now yum-cron
```

- **Patch and lock down the CMS:** Keep Joomla! core and third-party extensions current, disable verbose PHP/Joomla error output in production (`public $error_reporting = 'none';` in `configuration.php`) so SQL exceptions never echo raw XPATH strings, restrict `/administrator/` access via VPN or IP allowlist, and grant the `configuration.php` MariaDB user privileges solely on the CMS database rather than `GRANT ALL ON *.*`.
- **Harden SSH and `sudoers`:** Enforce `PasswordAuthentication no` in `/etc/ssh/sshd_config`, verify every drop-in file across `/etc/sudoers` and `/etc/sudoers.d/*` for package managers, editors, or interpreters (`yum`, `dnf`, `apt`, `vim`, `python3`), and enable `Defaults use_pty` plus `Defaults log_output` for remaining administrative commands. Prefer centralized configuration management (Ansible or Puppet) over interactive `sudo` sessions on web servers.
- **Watch web and host telemetry:** Alert on Apache/Nginx bursts targeting `option=com_fields&view=fields&layout=modal` with `list[fullordering]=` SQL syntax (`EXTRACTVALUE`, `UPDATEXML`, `SLEEP`) or `HTTP 500` error spikes (`XPATH syntax error`), paired with `auditd` `execve` rules watching `yum` or `rpm` spawning `/bin/sh` or reading configuration files from `/tmp` or `/dev/shm`.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/protections/sui.gif)
