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
readingTime: 4
---

Konmachi~ **SuiiKawaii** here! 💙☄️ Even after hardening external ports, a single over-privileged local script or forgotten `NOPASSWD` rule can turn a low-privilege service compromise into full root control. In this field playbook, we walk through the exact local privilege escalation surfaces covered in TryHackMe's Linux Privilege Escalation path—from `sudoers` and SUID bits to capabilities, cron tasks, and systemd sandboxing.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## 1. The Local Privilege Boundary on Linux

On a multi-user Linux host, privilege boundaries separate unprivileged daemon accounts (such as `www-data` or `svc-backup`) from `UID 0` and kernel capabilities. Most local privilege escalations do not rely on kernel zero-days; they arise from operational shortcuts left behind during deployment: broad `sudo` rules, legacy setuid binaries, writable cron targets, or environment variables leaking across a privilege transition.

When auditing a host, work systematically from explicit delegation (`sudo`, Polkit) down to ambient filesystem permissions (SUID, capabilities, scheduled jobs, and service units).

---

## 2. Auditing Sudoers & Environment Inheritance

A `sudo` rule is only as safe as the command arguments and environment it permits. Allowing `NOPASSWD` on utilities that spawn subshells or read arbitrary files—or permitting wildcard paths without `--` option terminators—effectively grants unrestricted root access. Equally subtle is `env_keep += LD_PRELOAD` or `SETENV`, which allows an unprivileged caller to inject shared libraries before `execve` completes.

Start every host review by validating syntax, listing effective rules, and inspecting drop-in fragments in `/etc/sudoers.d/`:

```bash
# Validate sudoers syntax and inspect drop-ins without modifying state
sudo visudo -c
sudo grep -rnE "NOPASSWD|SETENV|LD_PRELOAD|env_keep" /etc/sudoers /etc/sudoers.d/
sudo -l -U svc-web
```

Realistic lab output from an unhardened TryHackMe box immediately flags the problem:

```text
/etc/sudoers: parsed OK
/etc/sudoers.d/webops:1:svc-web ALL=(root) NOPASSWD: /usr/bin/tar, /usr/local/bin/backup.sh
Matching Defaults entries for svc-web on thm-box:
    env_reset, mail_badpass, env_keep+=LD_PRELOAD
```

Here, both `env_keep+=LD_PRELOAD` and unrestricted `/usr/bin/tar` (which supports `--checkpoint-action=exec=...`) break containment. Restrict `sudoers` entries to exact, immutable script paths with fixed arguments, remove `LD_*` from `env_keep`, and enforce `Defaults secure_path` plus `Defaults use_pty` for session logging.

---

## 3. Hunting Unexpected SUID Binaries & POSIX Capabilities

Setuid (`4000`) and setgid (`2000`) binaries execute with the effective UID/GID of the file owner regardless of who invokes them. Modern distributions also use fine-grained Linux capabilities (like `cap_net_bind_service` or `cap_dac_read_search`) attached via extended attributes (`security.capability`), which traditional `find -perm` scans miss completely.

Run both checks together and diff the output against your golden OS package manifest:

```bash
# Enumerate SUID/SGID files and POSIX file capabilities
find / -xdev \( -perm -4000 -o -perm -2000 \) -type f -exec ls -la {} + 2>/dev/null
getcap -r / 2>/dev/null
```

If an interpreter (such as `/usr/bin/python3.11`) carries `cap_setuid+ep`, or a custom C wrapper sits in `/usr/local/bin/` with `4755` permissions and invokes `system("cp ...")` using a relative command name, any local user can hijack `PATH` or call `os.setuid(0)` directly. Strip unnecessary SUID bits (`chmod u-s`) and remove excessive capabilities (`setcap -r`), replacing them with narrow systemd unit directives instead.

---

## 4. Cron Jobs, PATH Ordering & Systemd Unit Hardening

Scheduled tasks running as `root` frequently execute helper scripts stored in application directories or rely on a permissive `PATH`. Check `/etc/crontab`, `/etc/cron.d/`, `/var/spool/cron/crontabs/`, and systemd timers to verify that neither the executed script nor any parent directory in its path is writable by non-root users.

```bash
# Inspect scheduled timers, writable systemd units, and service exposure scores
systemctl list-timers --all --no-pager
find /etc/systemd/system /lib/systemd/system -type f -writable 2>/dev/null
systemd-analyze security app-worker.service | head -n 15
```

Rather than wrapping privileged tasks in SUID binaries or root cron jobs, run background workers as dedicated unprivileged users and apply a systemd drop-in override (`/etc/systemd/system/app-worker.service.d/hardening.conf`):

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

Setting `NoNewPrivileges=yes` sets the kernel `PR_SET_NO_NEW_PRIVS` flag on the process tree, ensuring neither the service nor any child process it spawns can gain privileges via SUID binaries or file capabilities—even if a future package update introduces one.

---

## 5. Defensive Hardening Checklist

- **Enforce narrow `sudo` rules:** Pin full binary paths and fixed arguments, disable `LD_*` inheritance via `env_reset`, and audit `/etc/sudoers.d/` in configuration management.
- **Baseline SUID and capabilities:** Diff `find / -perm -4000` and `getcap -r /` in CI/CD or host compliance checks; never assign `cap_setuid` or `cap_dac_override` to interpreters.
- **Lock down scheduled tasks:** Ensure root-owned scripts live in `0755` root-owned directories with `0700` or `0750` file modes and explicit absolute paths.
- **Sandbox services with systemd:** Enable `NoNewPrivileges=yes`, `ProtectSystem=strict`, `PrivateTmp=yes`, and minimal `CapabilityBoundingSet` on every daemon.
- **Monitor privilege transitions:** Forward `auditd` events for `/etc/sudoers.d`, `execve` with `euid=0`, and `setuid` syscalls to central SIEM alerting.

---

## Thanks for reading!

Keep your privilege boundaries crisp and your hosts audited — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/behemoth/sui.gif)
