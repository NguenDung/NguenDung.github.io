---
title: "Hack The Box — Bashed: Forgotten Dev Tools & Root Cron Directory Hygiene"
description: "Auditing forgotten `/dev/` test directories and world-writable root cron script folders on Linux application hosts."
pubDate: "2025-08-11"
slug: "htb-bashed-dev-webshell-and-cron-hardening"
category: "Linux"
series: "hackthebox"
seriesOrder: 13
difficulty: "Beginner"
tags: ["hackthebox","linux","cron","permissions","priv-esc"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 5
---

Temporary troubleshooting tools left inside a webroot have a habit of outliving the sprint that created them. You drop a diagnostic script in `/var/www/html/dev/` to verify PHP execution during initial server bring-up, test it once over HTTP, move on to firewall rules, and forget it exists. On **Hack The Box — Bashed**, that exact oversight combines with two local trust-boundary errors—an unrestricted `sudo` rule for `www-data` and a `root` cron job pulling code from a non-root directory—to turn a static Apache showcase site into a full host compromise.

![Suisei Intro](/assets/images/maze/suipad.gif)

---

## The Three Broken Boundaries on Bashed

None of the steps on Bashed rely on software CVEs or binary exploitation. Instead, three routine administration shortcuts link into a clean escalation path:

```text
  HTTP :80 ──▶ /var/www/html/dev/phpbash.php   (Apache mod_php executes as uid=33 www-data)
                     │
                     ▼  sudo -u scriptmanager  (NOPASSWD: ALL — breaks daemon isolation)
               uid=1000(scriptmanager)
                     │
                     ▼  /scripts/test.py       (dir owned by scriptmanager, executed by root cron)
               root (uid=0) every 60s
```

Notice how each layer fails independently. Even if `phpbash.php` were exposed, removing the `www-data -> scriptmanager` rule would contain the blast radius to `www-data`. Even with the `sudo` rule intact, locking down `/scripts/` ownership would stop the jump to `root`.

---

## Exposed Diagnostic Routes Under `DocumentRoot`

The landing page on Bashed describes `phpbash`, a semi-interactive browser shell wrapper written in PHP. Because Apache serves `/var/www/html` directly via `mod_php` (or `php-fpm`), placing `phpbash.php` inside `/var/www/html/dev/` makes it reachable to any unauthenticated HTTP client on port `80`. Under the hood, `phpbash` simply forwards shell commands through PHP's `proc_open()` or `shell_exec()` inside the Apache worker's `www-data` context.

Notice an architectural detail here as well: under `mod_php`, every virtual host served by Apache shares the same OS user (`www-data`), meaning a stale test script in *any* vhost or subdirectory compromises the entire web tier. Moving to dedicated `php-fpm` pools—one UNIX socket and one unprivileged service UID per application, paired with `open_basedir`—limits lateral file exposure between apps even when a developer drops a debug route in the wrong folder.

When auditing a web host, inventory every file under the webroot and verify that debug routes, `.git/` metadata, `phpinfo.php`, or admin wrappers never shipped with the deployment:

```bash
# Lab check: verify whether leftover dev endpoints respond publicly
curl -s -o /dev/null -w "%{http_code} %{url_effective}\n" http://10.10.10.68/dev/phpbash.php

# Host inventory: list files, ownership, and modes across Apache's webroot
find /var/www/html -maxdepth 3 -printf "%M %u:%g %p\n" | sort
```

A common misconception is that adding `disable_functions = exec,shell_exec,system,passthru,proc_open` in `php.ini` makes an exposed dev shell harmless. While `disable_functions` is worthwhile defense-in-depth, it is not a replacement for deleting the script—PHP extensions, `putenv`/`mail` tricks on older builds, or `FFI` (when enabled) can still bypass function denylists, and any file-read primitives inside the script remain active.

---

## Why `www-data` Should Never Hold `NOPASSWD: ALL`

Once inside the host as `www-data`, checking `sudo -l` exposes a wide-open lateral rule:

```bash
$ id
uid=33(www-data) gid=33(www-data) groups=33(www-data)

$ sudo -l
Matching Defaults entries for www-data on bashed:
    env_reset, mail_badpass, secure_path=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

User www-data may run the following commands on bashed:
    (scriptmanager : scriptmanager) NOPASSWD: ALL
```

Allowing an internet-facing service user (`www-data`) to execute arbitrary binaries as an internal automation account (`scriptmanager`) erases the Unix privilege boundary between them. If a web application genuinely needs to trigger an asynchronous maintenance task, use an unprivileged message queue, a dedicated local socket with strict input validation, or at minimum a single argument-locked script inside `/usr/local/sbin/`.

---

## Cron Execution, Parent Directory Ownership & Subtle Pitfalls

Transitioning to `scriptmanager` reveals `/scripts/` at the root of the filesystem:

```bash
$ ls -ld /scripts /scripts/*
drwxrwxr-- 2 scriptmanager scriptmanager 4096 Jun  2  2022 /scripts
-rw-r--r-- 1 scriptmanager scriptmanager  185 Jun  2  2022 /scripts/test.py
-rw-r--r-- 1 root          root          12 Jun  2  2022 /scripts/test.txt
```

Every minute, `root`'s `cron` daemon wakes up (`stat`s `/etc/crontab`, `/etc/cron.d/`, and `/var/spool/cron/crontabs/` for changes), forks a child with `uid=0`, and runs `/scripts/test.py`—evidenced by `test.txt`'s `root:root` ownership and 60-second `mtime` updates.

Here is the subtle filesystem invariant many admins miss: **protecting the script file alone is not enough if the parent directory is writable by a non-root user**. Suppose `/scripts/test.py` were owned by `root:root` with mode `0644`, while `/scripts/` remained owned by `scriptmanager`. In POSIX filesystems, unlinking or renaming a file requires write permission on the *containing directory*, not on the file itself. `scriptmanager` could run `mv /scripts/test.py /scripts/test.py.bak` and create a fresh `/scripts/test.py` owned by `scriptmanager` before the next minute tick. On top of that, Python prepends the script's directory (`/scripts/`) to `sys.path[0]` at startup—so even if `test.py` were untouchable, any `import helper` inside a writable `/scripts/` folder invites module shadowing.

Watch out for two related cron pitfalls during host reviews:
- **Minimal cron environments:** Vixie/ISC `cron` executes commands via `/bin/sh` with a stripped environment (`PATH=/usr/bin:/bin` unless overridden in `crontab`). Scripts that rely on relative binaries or write into shared `/tmp` paths without `mktemp` frequently introduce race conditions.
- **Wildcard expansion in writable folders:** Scheduled shell jobs running `tar cf /backups/out.tar *` or `chown` with `*` inside a user-writable directory treat filenames starting with `--checkpoint=1` or `--checkpoint-action=exec=...` as CLI flags.

Where legacy `cron` entries aren't strictly required, migrating maintenance tasks to `systemd` service/timer pairs with `User=`, `ProtectSystem=strict`, `ReadOnlyPaths=`, and `PrivateTmp=yes` gives you kernel-enforced filesystem sandboxing that `crontab` simply lacks.

Audit every scheduled task—both classic `cron` and modern `systemd` timers—for writable scripts, writable parent directories, or wildcard injections:

```bash
# 1. Inspect active cron entries and systemd timer units
grep -rnE "^[^#]" /etc/crontab /etc/cron.d/ /var/spool/cron/crontabs/ 2>/dev/null
systemctl list-timers --all --no-pager

# 2. Trace full ancestor ownership chain for a scheduled script
namei -l /scripts/test.py

# 3. Check custom script directories for non-root write access
find /scripts /usr/local/sbin /usr/local/bin -writable -ls 2>/dev/null
```

---

## Durable Hardening & Auditd Telemetry

Close all three gaps systematically instead of only deleting `phpbash.php`:

1. **Enforce clean webroots in CI/CD & Apache config:** Exclude `dev/`, `.git/`, and debug scripts from release artifacts, and explicitly deny hidden/dev paths in the virtual host:

```apache
<DirectoryMatch "/(\.git|dev|debug)(/|$)">
    Require all denied
</DirectoryMatch>
```

2. **Lock down `/scripts/` ownership and permissions:** Both the folder and every script inside it must belong to `root:root` without group/other write bits (`chown -R root:root /scripts && chmod 0750 /scripts && chmod 0700 /scripts/test.py`).
3. **Monitor cron configs and `/proc` visibility:** Mount `/proc` with `hidepid=2` (where compatible with monitoring agents) so `www-data` cannot inspect `root` command lines in real time, and add `auditd` watches on cron definitions and privileged script directories:

```bash
# /etc/audit/rules.d/99-cron-hygiene.rules
-w /etc/crontab -p wa -k cron_config_change
-w /etc/cron.d/ -p wa -k cron_config_change
-w /var/spool/cron/crontabs/ -p wa -k cron_config_change
-w /scripts/ -p wa -k privileged_script_tamper
```

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
