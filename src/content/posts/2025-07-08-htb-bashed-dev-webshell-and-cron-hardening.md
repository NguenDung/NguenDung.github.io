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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we are looking at **Bashed**, a classic beginner-friendly Linux box that packs an uncomfortably realistic operational lesson. Even without memory corruption or exotic zero-days, leaving one diagnostic script in a webroot and loosening permissions on a scheduled job folder is enough to hand over an entire host.

![Suisei Intro](/assets/images/maze/suipad.gif)

---

## Why Forgotten Dev Artifacts Keep Breaking Linux Hosts

Most production incidents do not start with sophisticated implants; they start with convenience shortcuts taken during initial server bring-up. On **Bashed**, the application landing page showcases `phpbash`, a browser-based interactive shell wrapper meant for local troubleshooting. During setup, a test copy was placed inside `/var/www/html/dev/` on Apache and never cleaned up before the host went live.

Because the `/dev/` directory sat directly inside the public `DocumentRoot` with no authentication middleware, IP allowlist, or basic auth prompt, any client on port `80` could reach `/dev/phpbash.php` and execute OS commands under the `www-data` service account. In real enterprise environments, the exact same failure pattern shows up with leftover `/adminer.php`, `/phpinfo.php`, `.git/` directories, or forgotten staging routes.

---

## Inspecting the Webroot & Service Account Pivot

When auditing a Linux web server, the first check is inventorying everything Apache or Nginx is actually serving. A quick directory and HTTP status check against a lab instance immediately highlights exposed tooling paths:

```bash
# Lab verification: check for common leftover dev/debug paths and inspect webroot files
curl -s -o /dev/null -w "%{http_code} %{url_effective}\n" http://10.10.10.68/dev/phpbash.php
find /var/www/html -maxdepth 3 -type f -printf "%M %u:%g %p\n" | sort
```

Once inside the `www-data` context, privilege auditing quickly surfaces the next misconfiguration: an overly broad `sudoers` entry allowing the web server user to transition into a non-root automation user (`scriptmanager`) without a password:

```bash
$ id
uid=33(www-data) gid=33(www-data) groups=33(www-data)

$ sudo -l
Matching Defaults entries for www-data on bashed:
    env_reset, mail_badpass, secure_path=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

User www-data may run the following commands on bashed:
    (scriptmanager : scriptmanager) NOPASSWD: ALL
```

Granting `www-data` unrestricted `NOPASSWD: ALL` access to another local account collapses the isolation boundary between the internet-facing daemon and internal batch scripts. If Apache only serves static assets or PHP views, `www-data` normally needs zero `sudo` rules at all.

---

## Auditing Root Cron Directories and File Ownership

Transitioning to `scriptmanager` exposes the final link in the chain. At the root of the filesystem sits `/scripts/`, a custom directory holding a Python maintenance script (`test.py`) and its output file (`test.txt`). Checking ownership and timestamps reveals that `test.txt` is owned by `root` and updated every minute, while `/scripts/` and `test.py` remain owned by `scriptmanager`:

```bash
$ ls -ld /scripts /scripts/*
drwxrwxr-- 2 scriptmanager scriptmanager 4096 Jun  2  2022 /scripts
-rw-r--r-- 1 scriptmanager scriptmanager  185 Jun  2  2022 /scripts/test.py
-rw-r--r-- 1 root          root          12 Jun  2  2022 /scripts/test.txt

# Audit all system cron definitions and check whether targets or parent folders are writable
grep -rnE "^[^#]" /etc/crontab /etc/cron.d/ /var/spool/cron/crontabs/ 2>/dev/null
find /scripts /usr/local/sbin /usr/local/bin -writable -ls 2>/dev/null
```

This is a classic privilege boundary mismatch: **root's scheduler trusts code stored inside a directory controlled by a lower-privileged user**. Even if `test.py` itself were set to `0644` and owned by `root`, a writable parent directory allows an unprivileged owner to rename the file and drop a replacement in its place before the next cron tick fires.

---

## Durable Hardening: Webserver Denylists, Auditd, and Permissions

Fixing this class of exposure requires tightening all three layers—webroot packaging, `sudoers` policy, and cron filesystem hygiene—rather than merely deleting `phpbash.php`:

```apache
# 1. Block accidental /dev or debug artifacts at the Apache vhost layer
<Directory "/var/www/html/dev">
    Require all denied
</Directory>

# 2. Enforce strict root-only ownership on scheduled script directories
# chown -R root:root /scripts && chmod 0750 /scripts && chmod 0700 /scripts/test.py
```

Pair those filesystem fixes with `auditd` watches on cron definitions and script directories so any unexpected modification triggers an alert immediately:

```bash
# /etc/audit/rules.d/99-cron-hygiene.rules
-w /etc/crontab -p wa -k cron_config_change
-w /etc/cron.d/ -p wa -k cron_config_change
-w /var/spool/cron/crontabs/ -p wa -k cron_config_change
-w /scripts/ -p wa -k privileged_script_tamper
```

Key takeaways to bring into every Linux host audit:
- **Build-time hygiene:** Strip debug shells, test routes, and `.env` / `.git` artifacts in CI before deploying to a webroot.
- **Zero-sudo web daemons:** Remove `NOPASSWD: ALL` entries for `www-data` or `nginx`; if a web worker must trigger a privileged task, expose a narrow, argument-validated wrapper or queue.
- **Parent directory invariance:** Every script run by `root` cron—and every directory component leading to it—must be owned by `root:root` with no group or world write bits (`0750` or `0700`).

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
