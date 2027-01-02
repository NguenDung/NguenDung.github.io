---
title: "TryHackMe — Linux Privilege Auditing: SUID, Capabilities & Sudoers Hygiene"
description: "Systematic defensive checklist for auditing Linux SUID binaries, POSIX file capabilities, writable cron scripts, and tight sudoers rules."
pubDate: "2024-04-12"
slug: "thm-linux-hardening-and-least-privilege"
category: "Linux"
series: "tryhackme"
seriesOrder: 8
difficulty: "Beginner"
tags: ["tryhackme", "linux", "priv-esc", "suid", "permissions", "cron"]
featured: false
comments: true
readingTime: 5
---

Hello, **SuiiKawaii** here! 💙☄️ When auditing Linux hosts in TryHackMe labs or real production servers, full root compromise rarely comes from a dramatic kernel zero-day—it usually comes from quiet permission drift left behind over months of administration. Today we'll walk through how SUID bits, POSIX file capabilities, sudoers rules, and cron paths actually interact with the Linux kernel's credential model, and how to audit them cleanly.

![Suisei Intro](/assets/images/natas/suipad.gif)

---

## Why Least Privilege Drifts on Linux

Every Linux process tracks multiple user identifiers in kernel memory: the **real UID** (`ruid`, who launched the process), the **effective UID** (`euid`, which the kernel checks for file and syscall permissions), and the **saved set-user-ID** (`suid`, used when dropping and restoring privileges). On a clean host, transitions from an unprivileged `ruid` to `euid=0` should happen only through tightly audited gates like `sudo`, `su`, or `passwd`.

Over time, convenience changes erode those gates. An engineer sets `CAP_NET_RAW` on a diagnostic binary, adds a wildcard `sudo` exception for log rotation, or drops a maintenance script into `/etc/cron.d` owned by a service group. Auditing those surfaces systematically lets defenders collapse privilege-escalation paths before an attacker with a foothold ever enumerates them.

---

## Auditing SUID and SGID Binaries

When an executable carries the SUID (`04000`) or SGID (`02000`) mode bit, `execve()` elevates the child process's `euid` or `egid` to the file's owner or group. Note that modern Linux kernels ignore SUID on interpreted scripts starting with `#!` to avoid race conditions between interpreter startup and file reads—meaning SUID risk concentrates on compiled ELF binaries or custom C wrappers around scripts.

A fast discovery pass skips virtual filesystems (`/proc`, `/sys`, `/dev`) and cross-checks every hit against the distribution's package database so unexpected or modified binaries stand out immediately:

```bash
# Enumerate SUID/SGID files on real filesystems only
find / -xdev \( -perm -4000 -o -perm -2000 \) -type f -printf '%m %u:%g %p\n' 2>/dev/null

# Sample output on a lab host
4755 root:root /usr/bin/sudo
4755 root:root /usr/bin/passwd
4755 root:root /usr/local/bin/backup-helper   # Not from a distro package!

# Verify whether the suspicious binary belongs to an installed Debian package
dpkg -S /usr/local/bin/backup-helper
# dpkg-query: no path found matching pattern /usr/local/bin/backup-helper
```

Any custom binary not tracked by `dpkg` or `rpm` deserves immediate inspection with `strings`, `ldd`, and `objdump`. Common flaws in lab-built SUID wrappers include calling `system("tar ...")` without an absolute path (allowing `$PATH` hijacking) or inheriting `LD_PRELOAD` when linked carelessly—though `ld.so` strips `LD_*` variables whenever `AT_SECURE` is set (`ruid != euid`).

---

## POSIX File Capabilities (`getcap`)

Instead of granting full `euid=0` via SUID, Linux divides root authority into discrete **file capabilities** stored in the `security.capability` extended attribute. That model is safer in theory, yet several capabilities remain equivalent to full root if assigned to general-purpose tools or interpreters:

- `cap_setuid`: Allows calling `setuid(0)` directly from any process running the binary.
- `cap_dac_read_search`: Bypasses file read and directory search checks across the entire filesystem (exposing `/etc/shadow` or SSH private keys).
- `cap_sys_ptrace` / `cap_sys_admin`: Enables attaching to root processes or mounting filesystems.

```bash
# Recursively inspect file capabilities across the host
getcap -r / 2>/dev/null

# Realistic output showing expected vs. dangerous capabilities
/usr/bin/ping cap_net_raw=ep
/usr/bin/mtr-packet cap_net_raw=ep
/usr/bin/python3.11 cap_setuid=ep        # Critical finding: unrestricted UID 0 transition
/usr/local/bin/log-reader cap_dac_read_search=ep
```

Here, `/usr/bin/ping` holding `cap_net_raw=ep` (effective and permitted) is standard, whereas `cap_setuid=ep` on an interpreter like `python3.11` gives any local user instant UID 0 execution. Remove dangerous capabilities with `sudo setcap -r /usr/bin/python3.11` and isolate privileged log reading behind a dedicated system service.

---

## Sudoers Hygiene and Cron Job Boundaries

`sudo -l` reveals which commands the current user may run as another user. Two subtle mistakes dominate real audits: granting `NOPASSWD` to binaries capable of spawning subshells or reading arbitrary files (`less`, `vim`, `find`, `awk`, `env`), and using unanchored shell wildcards in command arguments. For example, allowing `/bin/tar -czf /var/backups/app.tar.gz *` or `/usr/bin/systemctl restart app-*` often permits option injection (`--checkpoint-action=exec=...`) or path traversal (`../`).

Similarly, cron jobs defined in `/etc/crontab` or `/etc/cron.d/*` execute as `root` on a predictable schedule. If the cron `PATH` includes a user-writable directory, or if the invoked script itself has `0664` permissions owned by a non-root group, any member of that group can alter root's next scheduled run.

```text
# RISKY /etc/sudoers.d/support-ops (wildcard + pager shell escape)
svc_ops ALL=(root) NOPASSWD: /usr/bin/less /var/log/app/*

# HARDENED /etc/sudoers.d/support-ops
Defaults!/usr/bin/journalctl noexec
Defaults env_reset, secure_path="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
svc_ops ALL=(root) NOPASSWD: /usr/bin/journalctl -u app.service --no-pager -n 100
```

Always validate drop-in edits with `visudo -cf /etc/sudoers.d/support-ops` before saving; a syntax error locks out `sudo` across the system. Adding `Defaults noexec` blocks `execve()` from child binaries when supported by the pager or tool, and fixed flags eliminate wildcard expansion.

---

## Baseline Verification Script

Once you remediate a host, capture a deterministic baseline so future package updates or ad-hoc changes trigger alerts immediately:

```bash
#!/usr/bin/env bash
set -euo pipefail

AUDIT_DIR="/var/log/priv-audit"
mkdir -p "$AUDIT_DIR"

{
  echo "=== SUID/SGID ==="
  find / -xdev \( -perm -4000 -o -perm -2000 \) -type f 2>/dev/null | sort
  echo "=== CAPABILITIES ==="
  getcap -r / 2>/dev/null | sort
  echo "=== WORLD-WRITABLE CRON TARGETS ==="
  find /etc/cron* /var/spool/cron -perm -002 -ls 2>/dev/null
} > "${AUDIT_DIR}/baseline-$(date +%F).txt"
```

Diffing today's snapshot against a known-good baseline turns privilege auditing from a reactive one-off lab exercise into repeatable host hygiene.

---

## Thanks for reading!

Keep your permissions tight and your baselines clean — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
