---
title: "Hack The Box — Hardening Linux Cron Jobs & Automated Maintenance Scripts"
description: "Eliminating writable script paths, wildcard expansion hazards, and overly privileged scheduled jobs on Linux servers."
pubDate: "2025-01-08"
slug: "htb-lab-cron-and-scheduled-task-hardening"
category: "Linux"
series: "hackthebox"
seriesOrder: 7
difficulty: "Beginner"
tags: ["hackthebox", "linux", "cron", "priv-esc", "permissions"]
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! ✨ On Hack The Box Linux machines, misconfigured scheduled jobs are one of the cleanest lessons in why **least privilege** matters for background automation. A tiny maintenance one-liner that runs as `root` every minute can accidentally hand an unprivileged user full system control through file permissions, `PATH` ordering, or shell wildcard expansion. Let's inspect how these flaws occur and how to replace fragile crontabs with hardened `systemd` timers.

![Suisei Intro](/assets/images/natas/suipad.gif)

## Scheduled Automation & Privilege Boundaries

Cron daemons (`cron`, `crond`) execute commands listed in `/etc/crontab`, `/etc/cron.d/*`, `/etc/cron.{hourly,daily,weekly,monthly}`, and per-user spool files in `/var/spool/cron/crontabs/`. Whenever a job runs as `root`, every directory, script, binary, and argument it touches becomes part of the privileged trust surface.

To audit scheduled automation on a Linux host, start by listing all cron definitions and checking ownership and write bits across referenced scripts:

```bash
# Inspect system-wide crontabs and verify no scripts or parent dirs are group/world-writable
cat /etc/crontab
ls -la /etc/cron.d /etc/cron.daily /etc/cron.hourly
find /etc/cron* /usr/local/sbin /opt/scripts -type f \( -perm -0002 -o -perm -0020 \) -ls 2>/dev/null
```

## Three Classic Cron Failure Modes

In lab audits and production incidents alike, three patterns account for almost all cron privilege escalations:

1. **Writable scripts or parent directories:** If `/opt/scripts/cleanup.sh` is owned by `root` (`0755`), yet `/opt/scripts/` is writable by a service group, an unprivileged user can rename and replace `cleanup.sh` before the next tick.
2. **Relative `PATH` resolution:** Writing `backup.sh` instead of `/usr/local/sbin/backup.sh` inside `/etc/crontab` lets cron resolve the command against its `PATH=` header. If a writable directory like `/home/deploy/bin` sits ahead of `/usr/sbin`, cron executes the wrong binary.
3. **Unquoted shell wildcards (`*`):** Shell globs expand alphabetically **before** the target utility parses its arguments. Calling `tar -czf /backups/logs.tgz *` inside `/var/log/app/` treats filenames starting with `--` (such as `--checkpoint=1` or `--checkpoint-action=exec=...`) as CLI flags rather than filenames!

## Hardened Maintenance Scripts & Wildcard Safety

Compare a vulnerable legacy maintenance script against a defensive Bash implementation:

```bash
#!/usr/bin/env bash
# BAD: relative paths, unquoted globs, no error handling
# cd /var/log/webapp && tar -czf /var/backups/webapp.tgz *

# GOOD: strict shell options, absolute binaries, and end-of-options (--) protection
set -euo pipefail
IFS=$'\n\t'

LOG_DIR="/var/log/webapp"
ARCHIVE="/var/backups/webapp-$(/usr/bin/date +%F).tgz"

# '--' stops tar from interpreting any filename starting with '-' as an option
/usr/bin/tar -czf "$ARCHIVE" -C "$LOG_DIR" -- .
/usr/bin/chmod 0640 "$ARCHIVE"
```

Notice two subtle improvements here:
- Using `-C "$LOG_DIR" -- .` archives the directory cleanly without relying on shell `*` expansion at all, neutralizing option-injection filenames.
- Calling `/usr/bin/tar`, `/usr/bin/date`, and `/usr/bin/chmod` by absolute path removes any dependency on inherited `PATH` variables.

For file-by-file operations where `find` is needed, always pair `-print0` with `xargs -0` (or `-exec ... +`) so spaces, newlines, or leading dashes in filenames never break parsing.

## Migrating Legacy Cron Jobs to Sandboxed Systemd Timers

Even a cleanly written Bash script shouldn't run as `root` if it only needs read access to `/var/log/webapp` and write access to `/var/backups`. Replacing `/etc/crontab` entries with a dedicated `systemd` service and timer lets you drop root completely and enforce kernel sandboxing:

```ini
# /etc/systemd/system/webapp-log-backup.service
[Unit]
Description=Archive webapp logs with strict sandboxing

[Service]
Type=oneshot
User=logarchiver
Group=logarchiver
ExecStart=/usr/local/sbin/backup-webapp-logs.sh
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
ReadOnlyPaths=/var/log/webapp
ReadWritePaths=/var/backups/webapp
CapabilityBoundingSet=
```

Pair that service with a matching `.timer` unit:

```ini
# /etc/systemd/system/webapp-log-backup.timer
[Unit]
Description=Run webapp log backup nightly

[Timer]
OnCalendar=daily
Persistent=true
RandomizedDelaySec=5m

[Install]
WantedBy=timers.target
```

With `NoNewPrivileges=yes`, `ProtectSystem=strict`, and an empty `CapabilityBoundingSet=`, even if a future script bug existed, the process runs unprivileged with read-only access to the OS tree and zero capability to escalate.

## Audit & Verification Commands

After deploying the timer, confirm permissions, active schedule state, and `systemd`'s built-in exposure score:

```bash
# Ensure script and unit files are owned by root:root and non-writable by others
stat -c "%a %U:%G %n" /usr/local/sbin/backup-webapp-logs.sh /etc/systemd/system/webapp-log-backup.*
# Expected: 750 root:logarchiver (script), 644 root:root (unit files)

systemctl daemon-reload
systemctl enable --now webapp-log-backup.timer
systemctl list-timers --all | grep webapp-log-backup
systemd-analyze security webapp-log-backup.service
```

Running `systemd-analyze security` gives you an immediate numerical exposure audit across namespaces, capabilities, and filesystem protections — turning scheduled maintenance from a classic CTF privilege escalation path into a verifiable, sandboxed workload.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/crypto/sui.gif)
