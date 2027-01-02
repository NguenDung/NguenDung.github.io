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
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Bashed** is one of those retired Hack The Box machines that looks simple on the surface, yet mirrors a surprising number of real-world cloud compromises. Instead of chasing an obscure kernel bug, this walkthrough analyzes the full three-stage trust chain—from an unauthenticated development shell in Apache all the way to an unsafe root cron directory—and shows how to re-architect each layer properly.

![Suisei Linux](/assets/images/advice/suihi.gif)

---

## Challenge Context & Initial Recon

Port scanning against the lab target shows only Apache HTTP (`80/tcp`) exposed on the network. While the landing page openly discusses `phpbash` as a web-based diagnostic project, the server operator left a live copy inside `/dev/phpbash.php`. Inspecting the HTTP response and Apache access logs illustrates how glaring this exposure looks from both an auditor's and defender's view:

```http
GET /dev/phpbash.php HTTP/1.1
Host: 10.10.10.68

HTTP/1.1 200 OK
Server: Apache/2.4.18 (Ubuntu)
Content-Type: text/html; charset=UTF-8
```

From a blue-team telemetry perspective, unauthenticated `200 OK` responses on `/dev/`, `/debug/`, or `/console` paths from external IPs are immediate high-confidence indicators of stray build artifacts or unauthorized web shells.

When reviewing an incident like **Bashed**, it also helps to inspect Apache's `access.log` alongside process trees (`ps auxf` or `auditd` `execve` logs). Because `phpbash.php` executes commands via PHP's `proc_open` or `shell_exec` directly under `www-data`, every shell command typed into the browser page leaves an unmistakable trail of `apache2` spawning `/bin/sh` child processes and sequential `POST /dev/phpbash.php` requests.

---

## Anatomy of the Trust Chain: Apache to Root

Bashed chains three distinct configuration mistakes, each weakening the blast radius containment of the previous layer:

1. **Publicly Routable Debug Tooling:** `/var/www/html/dev/phpbash.php` turns passive HTTP exposure into interactive shell execution as `www-data`.
2. **Unscoped `sudoers` Delegation:** `www-data` holds `(scriptmanager : scriptmanager) NOPASSWD: ALL`, allowing trivial lateral movement into a service account with broader filesystem ownership.
3. **Privilege Inversion in Scheduled Tasks:** A root-scheduled Python job executes code inside `/scripts/`, a directory owned by `scriptmanager`.

Notice how removing *any* single link breaks the chain, yet true defense-in-depth requires fixing all three.

---

## Tracing Cron Execution Without Guessing

When auditing a live Linux host (without blindly reading `/etc/crontab`, since root's user crontab in `/var/spool/cron/crontabs/root` isn't readable by non-root accounts), comparing file ownership and modification timestamps is the cleanest non-destructive verification method:

```bash
$ sudo -u scriptmanager stat -c "%U:%G %a %y %n" /scripts /scripts/test.py /scripts/test.txt
scriptmanager:scriptmanager 775 2022-06-02 10:14:00.000000000 +0000 /scripts
scriptmanager:scriptmanager 644 2022-06-02 10:14:00.000000000 +0000 /scripts/test.py
root:root 644 2025-08-23 14:15:01.104218902 +0000 /scripts/test.txt
```

Notice the `:01` second timestamp on `test.txt` owned by `root:root`. That confirms a root-privileged timer or cron job is evaluating `/scripts/test.py` every minute while trusting a directory writable by `scriptmanager` (`775` and owned by `scriptmanager`).

---

## Engineering Fixes Across CI/CD, Sudoers, and Systemd

A durable fix tackles the entire lifecycle from deployment to runtime execution:

First, enforce automated packaging exclusions so diagnostic routes never reach production webroots, and eliminate `NOPASSWD: ALL` for web service accounts:

```yaml
# Example CI deployment gate: fail the build if dev/debug paths exist in webroot artifact
- name: Verify clean webroot artifact
  run: |
    if find ./dist -regex '.*\(phpbash\|adminer\|phpinfo\|\.git\).*' | grep -q .; then
      echo "Forbidden development artifact detected in release bundle" >&2
      exit 1
    fi
```

Second, replace root crontabs pointing at custom folders with a dedicated **hardened `systemd` service and timer**. Unlike `cron`, `systemd` lets you pin ownership, isolate `/tmp`, make the filesystem read-only outside an explicit state folder, and drop privileges cleanly:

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
ReadWritePaths=/var/lib/housekeeping
```

Before enabling the unit, lock `/opt/housekeeping/` to `root:root` with mode `0750` (and `0644` on `test.py`) so `scriptmanager` can read and run the script without ever modifying it. If a job genuinely requires `root`, keep the script under `/usr/local/libexec/` owned `root:root` mode `0700`—never in a shared service-user directory. Pair that change with an explicit `visudo` review: remove any `(ALL) NOPASSWD: ALL` or `(scriptmanager) NOPASSWD: ALL` grants assigned to `www-data`, and keep web server accounts strictly confined to serving HTTP requests.

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/suisei/chibi.gif)
