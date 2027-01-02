---
title: "CyberDefenders — Linux Incident Triage: `auditd`, SSH Keys & Systemd Persistence"
description: "Checking common Linux persistence locations (`authorized_keys`, systemd timers, `/etc/ld.so.preload`, cron) and querying `ausearch` cleanly."
pubDate: "2023-06-30"
slug: "blueteam-linux-auditd-and-persistence-triage"
category: "Forensics"
series: "blueteam"
seriesOrder: 9
difficulty: "Intermediate"
tags: ["cyberdefenders","blue-team","linux","sysmon","forensics"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 4
---

Konmachi! **SuiiKawaii** here — when investigating a compromised Linux server in CyberDefenders labs or real incident response, killing a suspicious process is never enough. If an adversary planted an SSH key, dropped a `systemd` timer, or hooked `libc` via `/etc/ld.so.preload`, your host will re-beacon on the very next reboot or SSH login. Let's walk through a high-signal Linux triage and `auditd` telemetry playbook.

![Suisei Intro](/assets/images/formulaone/suipad.gif)

---

## Threat Model: Common Linux Persistence Vectors

Linux persistence relies heavily on native administrative primitives that look normal unless audited against baseline state:

| Mechanism | Typical Paths / Artifacts | Why Analysts Miss It |
|---|---|---|
| **SSH `authorized_keys`** | `/home/*/.ssh/authorized_keys`, `/root/.ssh/authorized_keys`, `sshd_config` (`AuthorizedKeysFile`) | Attackers append keys with `no-pty` or `command="..."` options, or point `AuthorizedKeysFile` to a hidden path |
| **`systemd` Units & Timers** | `/etc/systemd/system/*.service`, `~/.config/systemd/user/`, `/usr/local/lib/systemd/system/` | Masked or innocently named units (e.g., `udev-helper.service`) auto-restart on failure |
| **Dynamic Linker Hooks** | `/etc/ld.so.preload`, `LD_PRELOAD` in `/etc/profile` or `/etc/environment` | Intercepts `readdir`, `open`, or `accept` inside userland tools (`ps`, `ls`, `ss`) to hide implants |
| **Scheduled Tasks** | `/etc/crontab`, `/etc/cron.d/*`, `/var/spool/cron/crontabs/*`, `/etc/anacrontab` | Base64 or hidden dot-script invocations running every few minutes |

---

## Phase 1: Read-Only Persistence Triage Sweep

Before modifying anything on an affected host (which destroys timestamps and volatile evidence), run a read-only sweep inspecting SSH keys, `systemd` overrides, cron jobs, and linker preloads:

```bash
# 1. Inspect SSH authorized_keys and non-default AuthorizedKeysFile directives
grep -rn "AuthorizedKeysFile\|PermitRootLogin\|ForceCommand" /etc/ssh/sshd_config /etc/ssh/sshd_config.d/ 2>/dev/null
find /home /root -maxdepth 3 -name "authorized_keys*" -exec stat -c "%y %U:%G %a %n" {} + -exec cat {} \; 2>/dev/null

# 2. Check custom systemd units, timers, and user-level services
systemctl list-unit-files --state=enabled --no-pager
find /etc/systemd/system /usr/local/lib/systemd/system /home/*/.config/systemd/user -maxdepth 2 -type f 2>/dev/null

# 3. Inspect dynamic linker preload & scheduled cron entries
cat /etc/ld.so.preload 2>/dev/null
ls -la /etc/cron.d/ /etc/cron.hourly/ /etc/cron.daily/ /var/spool/cron/crontabs/ 2>/dev/null
```

Also verify packaged binaries against your distribution's cryptographic manifests. If an attacker replaced `/usr/bin/sshd`, `ps`, or `libpam.so`, package verification flags modified hashes immediately:

```bash
# Debian / Ubuntu package integrity check (looks for 5 = MD5 mismatch)
dpkg -V 2>/dev/null | grep -E '^..5'

# RHEL / Rocky / AlmaLinux package integrity check
rpm -Va 2>/dev/null | grep -E '^..5'
```

---

## Phase 2: Querying `auditd` with `ausearch` & `aureport`

If `auditd` was running during the incident window, `/var/log/audit/audit.log` preserves syscall-level proof of how persistence was written—even if the attacker deleted their staging script afterward.

Use `ausearch` with `--interpret` (`-i`) so numeric UIDs, timestamps, and syscall numbers resolve into readable fields:

```bash
# Query execution events (SYSCALL execve) around a suspected window
ausearch -sc execve -ts 06/29/2023 14:00:00 -te 06/29/2023 18:00:00 -i

# Filter by custom rule key (-k) for SSH configuration or passwd changes
ausearch -k ssh_cfg -k identity_mod -i

# Summarize user logins and failed auth spikes
aureport -au --summary -i
```

A realistic `ausearch -k ssh_cfg -i` match reveals both the parent process (`ppid`), effective user (`euid`), and exact file touched:

```text
type=PROCTITLE msg=audit(06/29/2023 15:42:11.204:418) : proctitle=tee -a /root/.ssh/authorized_keys
type=PATH msg=audit(06/29/2023 15:42:11.204:418) : item=0 name=/root/.ssh/authorized_keys inode=918244 dev=fd:00 mode=file,600 ouid=root ogid=root rdev=00:00 nametype=NORMAL
type=SYSCALL msg=audit(06/29/2023 15:42:11.204:418) : arch=x86_64 syscall=openat success=yes exit=3 ... ppid=18922 pid=18945 auid=ubuntu uid=root gid=root euid=root comm=tee exe=/usr/bin/tee key=ssh_cfg
```

Notice `auid=ubuntu` vs `uid=root`: the audit login UID (`auid`) tracks the original authenticated session even after `sudo` or privilege escalation!

---

## Hardening Telemetry: High-Signal `/etc/audit/rules.d/` Baseline

Default `auditd` installations ship with almost no active rules. Deploy a focused rule file at `/etc/audit/rules.d/99-persistence.rules` to capture persistence writes and suspicious executions without drowning your SIEM in noise:

```ini
# Watch identity, sudoers, SSH keys/config, cron, systemd, and ld.so.preload
-w /etc/passwd -p wa -k identity_mod
-w /etc/shadow -p wa -k identity_mod
-w /etc/sudoers -p wa -k priv_esc
-w /etc/sudoers.d/ -p wa -k priv_esc
-w /etc/ssh/sshd_config -p wa -k ssh_cfg
-w /root/.ssh/authorized_keys -p wa -k ssh_cfg
-w /etc/systemd/system/ -p wa -k systemd_persist
-w /etc/ld.so.preload -p wa -k ld_preload
-w /etc/cron.d/ -p wa -k cron_persist

# Log 64-bit process executions (exclude noisy health checks if needed)
-a always,exit -F arch=b64 -S execve -k proc_exec
```

---

## Production Triage Checklist

- **Ship logs off-host in real time:** Stream `/var/log/audit/audit.log` via `audisp` / syslog / Vector / Wazuh to an append-only collector so root compromise cannot wipe local logs.
- **Lock down SSH key locations:** Enforce `AuthorizedKeysFile .ssh/authorized_keys` explicitly and monitor `User` systemd units in addition to `/etc/systemd/system/`.
- **Validate integrity before trusting local binaries:** Run `dpkg -V` or `rpm -Va` (or mount the disk offline in a clean forensic VM) whenever `/etc/ld.so.preload` or rootkit behavior is suspected.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/re/sui.gif)
