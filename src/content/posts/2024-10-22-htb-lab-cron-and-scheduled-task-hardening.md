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
readingTime: 5
---

A maintenance one-liner that works flawlessly in an interactive `root` shell often behaves very differently when `crond` runs it sixty seconds later. `cron` strips almost the entire user environment, defaults to `/bin/sh` instead of `bash`, and passes commands through a non-interactive subshell where directory permissions, `PATH` ordering, and wildcard expansion become part of the privileged attack surface.

![Suisei Intro](/assets/images/natas/suipad.gif)

## Inside `cron`'s Execution Environment

`cron` daemons read jobs from `/etc/crontab`, `/etc/cron.d/*`, `/etc/cron.{hourly,daily,weekly,monthly}`, and user spools in `/var/spool/cron/crontabs/`. When `crond` wakes up every minute to run a `root` entry, it forks a child process with minimal environment variables (`PATH=/usr/bin:/bin` unless overridden inside the crontab) and hands the command string to `/bin/sh -c`.

```text
/etc/crontab (PATH=/home/deploy/bin:/usr/local/sbin:/usr/bin:/bin)
   │
   ▼  fork() + execve("/bin/sh", ["-c", "tar -czf /backups/app.tgz *"])
+-------------------------------------------------------------------+
| 1. Relative command lookup?  --> Searches PATH left-to-right       |
| 2. Unquoted '*' glob?        --> /bin/sh sorts & expands filenames|
| 3. Writable script/parent?   --> mv + replace before tick fires   |
+-------------------------------------------------------------------+
   │
   ▼  Runs as UID 0 (root) with zero process or filesystem sandboxing
```

To audit a Linux host's scheduled tasks systematically, inspect every crontab alongside directory ownership—not just the script's own mode bits. Pay special attention to `anacron` tables (`/etc/anacrontab`) and systemd timer overrides in `/etc/systemd/system/`, since legacy servers often run both subsystems side by side and leave forgotten scripts behind after partial migrations:

```bash
# Dump system crontabs and check both scripts and parent directories for group/world write bits
cat /etc/crontab
ls -la /etc/cron.d /etc/cron.daily /etc/cron.hourly
find /etc/cron* /usr/local/sbin /opt/scripts \( -type f -o -type d \) \( -perm -0002 -o -perm -0020 \) -ls 2>/dev/null
```

## How Wildcard Injection, `PATH` Hijacking, and `/proc` Leaks Happen

Three distinct failure modes account for the majority of scheduled-job privilege escalations seen on Hack The Box and in production post-mortems:

1. **Parent-directory write permissions:** Even if `/opt/scripts/cleanup.sh` is `0755 root:root`, granting a service group write permission on `/opt/scripts/` lets any member of that group `mv cleanup.sh cleanup.sh.bak` and drop a new `cleanup.sh` owned by themselves—because directory entry creation depends on the parent directory's write bit, not the file's permissions.
2. **Relative `PATH` resolution:** Writing `backup.sh` instead of `/usr/local/sbin/backup.sh` inside `/etc/crontab` resolves the binary against the crontab's `PATH=` header. If a non-root directory such as `/home/deploy/bin` sits ahead of `/usr/sbin`, `crond` executes the user-controlled binary as `root`.
3. **Alphabetical glob expansion (`*`):** Before `tar` or `rsync` ever starts, `/bin/sh` expands `*` via `glob()` and sorts the resulting `argv[]` entries in ASCII order. Because `-` (`0x2d`) sorts before letters and digits, files named `--checkpoint=1` and `--checkpoint-action=exec=sh payload.sh` inside `/var/log/app/` get parsed as `tar` CLI flags rather than filenames.

One more subtle leak catches operators during incident triage: passing database passwords or API tokens as CLI flags inside a cron script exposes them in `/proc/<pid>/cmdline` to every local user watching `ps` or `pspy` while the job runs—unless `/proc` is mounted with `hidepid=2` and secrets are read from a `0600` credential file instead.

Admins also trip over `run-parts` and permission validation quirks across Linux distributions. On Debian and Ubuntu, placing a script named `backup.sh` inside `/etc/cron.daily/` causes `run-parts` to silently skip it because filenames containing a dot are ignored; engineers notice the silent failure and move the line into `/etc/cron.d/` with an ad-hoc `PATH` header. Worse, while `crond` checks that `/etc/cron.d/` drop-in files themselves are owned by `root` and not group- or world-writable, it performs zero permission checks on the target scripts or directories referenced inside those lines.

## Hardening Shell Maintenance Scripts

When a scheduled job genuinely requires a shell wrapper, lock down `PATH`, avoid unquoted globs, and pass `--` (end-of-options) before any dynamic paths. If the script writes intermediate files before archiving, create a private workspace with `mktemp -d` rather than writing predictable filenames into `/tmp`, which invites symlink-overwrite races unless `fs.protected_symlinks=1` is active:

```bash
#!/usr/bin/env bash
set -euo pipefail
IFS=$'\n\t'

LOG_DIR="/var/log/webapp"
ARCHIVE="/var/backups/webapp-$(/usr/bin/date +%F).tgz"

# '-C' + '-- .' avoids shell '*' expansion and blocks leading-dash filename injection
/usr/bin/tar -czf "$ARCHIVE" -C "$LOG_DIR" -- .
/usr/bin/chmod 0640 "$ARCHIVE"
```

When iterating over individual files with `find`, avoid `for f in $(find ...)`—which breaks on spaces and newlines—and pair `-print0` with `xargs -0` or `-exec ... +` instead. Also keep `umask 027` at the top of backup scripts so temporary archives are never created world-readable even briefly before `chmod` runs.

## Replacing Root Crontabs with Sandboxed `systemd` Timers

Even a bug-free Bash script rarely needs `UID 0`. If the job only reads `/var/log/webapp` and writes `/var/backups/webapp`, migrating from `/etc/crontab` to a `systemd` service-and-timer pair lets you drop `root` completely and enforce kernel-level isolation:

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
RestrictAddressFamilies=AF_UNIX
```

Pair that unit with a `.timer` that handles missed runs cleanly (`Persistent=true`) and spreads load (`RandomizedDelaySec`):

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

With `ProtectSystem=strict`, `PrivateTmp=yes`, and an empty `CapabilityBoundingSet=`, the kernel mounts the rest of the filesystem read-only for that process, isolates `/tmp` and `/var/tmp` in a private mount namespace, and strips all POSIX capabilities—so even a logic flaw inside the script cannot modify system binaries or pivot out of its directory boundaries. If the backup script needs a database token, `systemd`'s `LoadCredential=` directive passes the secret into a private `tmpfs` directory (`$CREDENTIALS_DIRECTORY`) readable only by `logarchiver`, keeping it completely out of process arguments and environment dumps.

## Verification and Exposure Scoring

After deploying the units, check permissions on both the script and unit definitions, activate the timer, and run `systemd-analyze security` to confirm the sandbox score:

```bash
# Verify strict ownership and non-writable permissions
stat -c "%a %U:%G %n" /usr/local/sbin/backup-webapp-logs.sh /etc/systemd/system/webapp-log-backup.*
# Expected: 750 root:logarchiver (script), 644 root:root (unit files)

systemctl daemon-reload
systemctl enable --now webapp-log-backup.timer
systemctl list-timers --all | grep webapp-log-backup
systemd-analyze security webapp-log-backup.service
```

You can also inspect `journalctl -u webapp-log-backup.service --since today` for clean exit codes and attach `auditd` watches on `/etc/crontab`, `/etc/cron.d/`, and `/var/spool/cron/` to alert whenever someone re-introduces legacy root cron jobs or modifies scheduled script directories out of band. Reviewing `systemd-analyze security` output after each timer change ensures no unit quietly regresses back to unrestricted root execution.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/crypto/sui.gif)
