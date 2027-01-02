---
title: "TryHackMe — Linux Privilege Escalation: Defensive Audit & Hardening Checklist"
description: "Systematic verification of sudoers, SUID binaries, cron jobs, and file permissions — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-11-07"
slug: "thm-linux-privilege-escalation-audit-checklist"
category: "Linux"
series: "tryhackme"
seriesOrder: 29
difficulty: "Beginner"
tags: ["tryhackme", "linux", "priv-esc", "suid"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 5
---

When `execve()` launches a setuid binary on Linux, the kernel sets `AT_SECURE=1` in the ELF auxiliary vector so `ld-linux.so` strips `LD_PRELOAD` and `LD_LIBRARY_PATH` before user code ever loads. Yet one careless `env_keep += LD_PRELOAD` line in `/etc/sudoers` overrides that safeguard—letting an unprivileged service user inject a shared constructor into a `NOPASSWD` command and take `euid=0` before `main()` runs. TryHackMe's **Linux Privilege Escalation** path revolves around exactly these operational gaps across `sudo`, SUID binaries, POSIX capabilities, cron jobs, and systemd units.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## How the Kernel Enforces Privilege Transitions

On a multi-user Linux host, privilege isolation separates low-privilege daemon accounts (`www-data`, `svc-backup`) from `UID 0` and root-equivalent kernel capabilities. Almost every local escalation in real deployments comes from administrative shortcuts rather than kernel bugs: overly broad `sudo` rules, legacy setuid wrappers, file capabilities on interpreters, or writable scripts invoked by root timers.

```text
Unprivileged Process (uid=33, euid=33)
   |
   +--> sudoers (NOPASSWD / env_keep) ----+
   +--> SUID bit (04755, euid=0) ----------+--> Kernel execve() & AT_SECURE
   +--> xattr security.capability --------+    (blocked if PR_SET_NO_NEW_PRIVS=1)
   +--> root cron / systemd timer --------+
```

Auditing a host systematically means tracing every path where a non-root caller can cross that boundary—starting with explicit delegation and moving down to ambient filesystem permissions.

---

## Auditing Sudoers, Arguments, and Environment Inheritance

A `sudo` rule is only as tight as its flags, path anchoring, and environment policy. Granting `NOPASSWD` on utilities that spawn interactive shells (`vim`, `less`, `find`, `tar`), omitting `--` option terminators before user-controlled filenames, or leaving wildcards (`*`) unanchored turns narrow maintenance rules into root shells. Equally dangerous is `SETENV` or `env_keep += LD_PRELOAD`, which passes attacker-controlled dynamic linker variables across the privilege boundary.

Validate syntax and inspect drop-ins under `/etc/sudoers.d/` first:

```bash
# Validate sudoers syntax and check effective rules without modifying state
sudo visudo -c
sudo grep -rnE "NOPASSWD|SETENV|LD_PRELOAD|LD_LIBRARY_PATH|env_keep" /etc/sudoers /etc/sudoers.d/
sudo -l -U svc-web
```

Realistic lab output from an unhardened TryHackMe target immediately exposes two separate escalation paths:

```text
/etc/sudoers: parsed OK
/etc/sudoers.d/webops:1:svc-web ALL=(root) NOPASSWD: /usr/bin/tar, /usr/local/bin/backup.sh
Matching Defaults entries for svc-web on thm-box:
    env_reset, mail_badpass, env_keep+=LD_PRELOAD
```

Here both `env_keep+=LD_PRELOAD` and unrestricted `/usr/bin/tar` (via `--checkpoint-action=exec=...`) break containment. Even when a rule appears scoped to a safe command like `/bin/chown -R svc-web:svc-web /var/www/uploads/*` or `/usr/bin/tar -cf /backups/site.tar *`, shell glob expansion hands filenames beginning with `--` directly to the binary as CLI flags—allowing an unprivileged user who can create `--checkpoint=1` and `--checkpoint-action=exec=sh` inside that directory to execute arbitrary commands as root. Always place `--` end-of-options markers before variable paths, pin `sudoers` entries to immutable scripts with fixed arguments, purge `LD_*` from `env_keep`, and enforce `Defaults env_reset`, `Defaults secure_path`, and `Defaults use_pty`.

---

## SUID/SGID Binaries and POSIX File Capabilities

Setuid (`04000`) and setgid (`02000`) executables swap `euid`/`egid` to the file owner inside `execve()`. Modern Linux distributions also attach fine-grained POSIX capabilities (such as `cap_net_bind_service` or `cap_dac_read_search`) in the `security.capability` extended attribute (`xattr`), which standard `find -perm` scans miss altogether.

Audit both mechanisms together and diff the list against a known-good OS package baseline:

```bash
# Enumerate SUID/SGID binaries and extended-attribute file capabilities
find / -xdev \( -perm -4000 -o -perm -2000 \) -type f -exec ls -la {} + 2>/dev/null
getcap -r / 2>/dev/null
```

Two common failures appear in audits:
- **Interpreters with capabilities:** Assigning `cap_setuid+ep` to `/usr/bin/python3.11` or `perl` lets any local user call `os.setuid(0)` directly in a one-liner.
- **Relative `PATH` inside SUID C wrappers:** A custom `04755` binary invoking `system("cp /var/log/app.log /tmp")` inherits the caller's `PATH` unless sanitized, letting an attacker shadow `cp` inside `/tmp`.

Remove stray SUID bits with `chmod u-s`, strip excessive xattrs via `setcap -r`, and verify custom ELF binaries carry no writable `RPATH`/`RUNPATH` entries (`readelf -d <bin> | grep -E "RPATH|RUNPATH"`) or unquoted `$ORIGIN` library lookups. While reviewing host configuration, also verify `/etc/passwd` permissions (`0644`), check `/etc/ld.so.conf.d/` for user-writable drop-ins, and confirm any exported NFS shares enforce `root_squash` rather than `no_root_squash`.

---

## Cron Jobs, Directory Ownership, and Systemd Sandboxing

Root-owned cron jobs and systemd timers often break containment through filesystem permissions rather than script logic. Even if `/opt/scripts/cleanup.sh` is mode `0700` owned by `root`, if `/opt/scripts` itself is group-writable (`0775`) or `root` cron runs with a writable directory ahead of `/usr/bin` in `PATH`, an unprivileged user can swap the target binary or script cleanly.

```bash
# Inspect timers, world/group-writable unit files, and service exposure scores
systemctl list-timers --all --no-pager
ls -ld /etc/cron* /opt/scripts 2>/dev/null
find /etc/systemd/system /lib/systemd/system -type f -writable 2>/dev/null
systemd-analyze security app-worker.service | head -n 15
```

Instead of wrapping privileged actions in SUID binaries or root cron jobs, run background workers under dedicated service accounts and apply a systemd drop-in (`/etc/systemd/system/app-worker.service.d/hardening.conf`):

```ini
[Service]
User=svc-worker
Group=svc-worker
NoNewPrivileges=yes
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=/var/lib/app-worker
```

Enabling `NoNewPrivileges=yes` calls `prctl(PR_SET_NO_NEW_PRIVS, 1)` before `execve()`, which the kernel inherits irreversibly across `fork()` and `execve()`—blocking every child process from gaining privileges via SUID bits or `security.capability` attributes. Combined with `ProtectSystem=strict`, `PrivateTmp=yes`, and `SystemCallFilter=@system-service`, you can watch `systemd-analyze security` drop a unit's exposure score from `9.6 UNSAFE` down into the `1.x SAFE` range without touching application code.

---

## Hardening and Privilege Telemetry Checklist

- **Enforce narrow `sudo` rules:** Anchor absolute paths and exact arguments, keep `env_reset` and `secure_path`, and manage `/etc/sudoers.d/` through configuration management.
- **Baseline SUID and capabilities in CI:** Alert whenever `find / -xdev \( -perm -4000 -o -perm -2000 \)` or `getcap -r /` drifts from golden images; never grant `cap_setuid` or `cap_dac_override` to scripting runtimes.
- **Lock down scheduled execution paths:** Keep root-owned cron targets inside `0755` root-owned parent directories with `0700`/`0750` scripts and explicit absolute binary calls.
- **Harden systemd units:** Enable `NoNewPrivileges=yes`, `ProtectSystem=strict`, `PrivateTmp=yes`, and minimal `CapabilityBoundingSet` values on every daemon.
- **Log privilege escalations with `auditd`:** Watch `/etc/sudoers.d` writes and unexpected `euid=0` executions by non-root login sessions (`auid!=0`):

```bash
auditctl -a always,exit -F arch=b64 -S execve -F euid=0 -F auid!=0 -F auid!=4294967295 -k root_exec
```

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/behemoth/sui.gif)
