---
title: "HTB Retired — Bashed (Exposed Dev Shells & Cron Hardening)"
description: "Analytical notes from HTB Bashed: why leftover development tools in webroots are dangerous, auditing sudoers service users, and locking down world-writable cron folders."
pubDate: "2025-08-23"
slug: "htb-retired-bashed"
category: "Linux"
series: "hackthebox"
seriesOrder: 5
difficulty: "Intermediate"
tags: ["hackthebox", "web", "linux", "cron", "priv-esc"]
officialUrl: "https://app.hackthebox.com/machines/Bashed"
comments: true
readingTime: 5
---

Spotting `GET /dev/phpbash.php 200` in an Apache `access.log` followed two seconds later by `/usr/sbin/apache2` spawning `/bin/sh` is one of the clearest incident trails you can ask for on a Linux web server. **HTB Retired — Bashed** looks straightforward on paper because there is no memory corruption or tricky SQL parser bug, yet its three-step privilege chain mirrors real cloud compromises where forgotten debug tooling, permissive `sudoers` grants, and writable cron directories turn one stray file into root access.

![Suisei Linux](/assets/images/advice/suihi.gif)

---

## Anatomy of the Trust Chain: Apache to Root

Bashed breaks down into three independent boundary failures stacked vertically:

```text
Internet ──(80/tcp)──> /var/www/html/dev/phpbash.php (www-data)
                                 |
                    sudo -u scriptmanager (NOPASSWD: ALL)
                                 v
                       /scripts/ directory (775, scriptmanager)
                                 ^
                    root cron executes /scripts/*.py every 60s
```

Removing *any* single bridge interrupts the chain, yet real production hardening eliminates all three so no single regression exposes the host.

---

## Exposed Dev Shells & Web-Process Telemetry

Port scanning Bashed exposes only Apache HTTP (`80/tcp`). While the site itself hosts documentation about `phpbash`, a live copy sits unprotected inside `/dev/phpbash.php`:

```http
GET /dev/phpbash.php HTTP/1.1
Host: 10.10.10.68

HTTP/1.1 200 OK
Server: Apache/2.4.18 (Ubuntu)
Content-Type: text/html; charset=UTF-8
```

Under the hood, interactive PHP debug shells forward commands into `proc_open()`, `shell_exec()`, or `system()` under the `www-data` worker UID. Three operational nuances make this unmistakable both during live forensics and when writing detection rules:

1. **Non-interactive execution quirks:** Because `www-data` holds no controlling TTY (`pty`) inside a stateless HTTP worker, interactive utilities (`su`, `vim`, or `sudo` expecting a terminal password prompt) fail unless `NOPASSWD` is configured or a PTY wrapper is spawned—which is why `sudo -u scriptmanager` immediately stands out in `ps` and `auditd`.
2. **HTTP access-log fingerprints:** Unlike legitimate web pages that load accompanying CSS, JavaScript, and image assets, an interactive web shell generates repeated sequential `POST` or query-string `GET` requests to a single `.php` path from one external IP with varying response byte lengths.
3. **Process-tree anomalies:** A healthy PHP-FPM or `mod_php` worker serving static/database pages rarely forks `/bin/sh`, `python3`, `whoami`, or `sudo`. Watching parent-child `execve` events catches both `phpbash.php` and classic web shells regardless of filename:

```bash
# Auditd rule: alert whenever the web server UID (www-data = 33) executes a binary
sudo auditctl -a always,exit -F arch=b64 -S execve -F euid=33 -k web_exec_probe
```

---

## Sudoers Over-Delegation & Service Account Pivots

Once executing commands as `www-data`, checking `sudo -l` reveals `(scriptmanager : scriptmanager) NOPASSWD: ALL`. Teams frequently add rules like this during early deployment scripts so a web app can kick off helper scripts—forgetting that `ALL` grants arbitrary command execution (`bash`, `python3`, `vim`, or environment manipulation) as `scriptmanager`, completely collapsing the isolation boundary between the internet-facing web tier and internal automation user. Even granting `NOPASSWD` on a single interpreter such as `/usr/bin/python3` is equivalent to full shell access as that user.

Always audit `/etc/sudoers` and `/etc/sudoers.d/*` with `visudo -c` and grep for `NOPASSWD` grants assigned to service users (`www-data`, `nginx`, `node`). Notice also a common PHP hardening trap: setting `disable_functions = proc_open,shell_exec,exec,system,passthru` in `php.ini` raises the bar against accidental `phpbash` scripts, yet should never replace deleting stray tooling or fixing `sudoers`—attackers regularly bypass `disable_functions` when `putenv()` + `mail()` (`LD_PRELOAD`) or PHP `FFI` extensions remain enabled.

---

## Proving Cron Privilege Inversion Without Guessing

On Bashed, `www-data` and `scriptmanager` cannot read `/var/spool/cron/crontabs/root`, which is the exact behavior you expect on standard Linux permissions (`0600 root:crontab`). Rather than guessing blindly, comparing ownership, permissions, and nanosecond modification timestamps across `/scripts` confirms the scheduled job safely:

```bash
$ sudo -u scriptmanager stat -c "%U:%G %a %y %n" /scripts /scripts/test.py /scripts/test.txt
scriptmanager:scriptmanager 775 2022-06-02 10:14:00.000000000 +0000 /scripts
scriptmanager:scriptmanager 644 2022-06-02 10:14:00.000000000 +0000 /scripts/test.py
root:root 644 2025-08-23 14:15:01.104218902 +0000 /scripts/test.txt
```

Notice two critical details in that `stat` output:
- `test.txt` is owned by `root:root` and updates cleanly at `:01` seconds past the minute—confirming a root cron job executes `/scripts/test.py` (or iterates `/scripts/*.py`) every 60 seconds. During authorized incident response or host auditing, `pspy` (which watches `procfs` / `inotify` events without root privileges) or `auditd` `execve` logs confirm the exact command line and minimal cron `PATH` (`/usr/bin:/bin`).
- Both `/scripts` (`775`) and `test.py` (`644`) are owned by `scriptmanager`.

Even if `test.py` itself were locked `root:root 0644`, leaving the *parent directory* `/scripts` writable by `scriptmanager` is still fatal: directory write permission lets `scriptmanager` `mv` or `rm` the original `test.py` and replace it, or drop a shadowed local Python module (such as `os.py` or a third-party dependency) inside `/scripts` that `python3` imports ahead of the standard library via `sys.path[0]`. Wildcard cron loops (`for f in /scripts/*.py`) introduce a third failure mode if filenames themselves can be crafted to resemble CLI flags.

---

## Engineering Fixes Across CI/CD, Apache & Systemd

A durable remediation fixes build hygiene, web-server routing, `sudoers`, and scheduled-task confinement together:

First, block development artifacts before deployment and deny `/dev/` or sensitive extensions at the web server layer:

```yaml
# CI deployment gate: fail the build if debug shells or repo metadata exist in release files
- name: Verify clean webroot artifact
  run: |
    if find ./dist -regex '.*\(phpbash\|adminer\|phpinfo\|\.git\).*' | grep -q .; then
      echo "Forbidden development artifact detected in release bundle" >&2
      exit 1
    fi
```

```apache
# /etc/apache2/conf-available/hardening.conf — Deny stray debug paths & disable PHP in writable upload dirs
<LocationMatch "(?i)^/(\.git|dev|debug|phpinfo|adminer)">
    Require all denied
</LocationMatch>

<Directory "/var/www/html/uploads">
    AllowOverride None
    php_admin_flag engine off
</Directory>
```

Setting `AllowOverride None` inside writable upload paths is easy to overlook: without it, an attacker who cannot drop a `.php` file can still upload a `.htaccess` file containing `AddType application/x-httpd-php .jpg` and override server-wide MIME rules.

Second, replace root crontabs targeting custom folders with a **hardened `systemd` service and `.timer`**. Unlike `cron`, `systemd` pins working directories, strips privileges, mounts system trees read-only, and isolates `/tmp`—and you can verify active schedules with `systemctl list-timers --all` and score the resulting isolation quantitatively with `systemd-analyze security log-housekeeping.service`:

```ini
# /etc/systemd/system/log-housekeeping.service
[Unit]
Description=Scoped Log Housekeeping Task

[Service]
Type=oneshot
User=scriptmanager
Group=scriptmanager
ExecStart=/usr/bin/python3 /opt/housekeeping/test.py
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
CapabilityBoundingSet=
ReadWritePaths=/var/lib/housekeeping
```

Before enabling the timer, lock `/opt/housekeeping/` to `root:root` mode `0750` (with `0644` on `test.py` owned `root:root`) so `scriptmanager` can execute the code without ever modifying the script or directory contents. Moving off `cron` onto `systemd` timers also solves a classic operational blind spot: `cron` silently swallows script failures or queues local mail when no MTA exists, whereas `journalctl -u log-housekeeping.service` records exact exit statuses, stdout/stderr, and execution timestamps in one tamper-evident stream. If a task genuinely requires `root`, place it in `/usr/local/libexec/` owned `root:root` mode `0700`—never in a shared service-account directory. Finally, lock down `/var/www/html` ownership (`root:www-data`, mode `0640` on PHP files and `0750` on directories) so a compromised web worker cannot rewrite application code on disk for persistence, and strip every `NOPASSWD: ALL` grant from `www-data`.

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/suisei/chibi.gif)
