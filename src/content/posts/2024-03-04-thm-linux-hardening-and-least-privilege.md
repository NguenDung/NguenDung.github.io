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

Inheriting an older jump host or build VM almost always follows the same script: `sudo -l` looks harmless on the surface, yet one sweep with `find` and `getcap` uncovers a forgotten C wrapper in `/usr/local/bin` or `cap_setuid` left on a Python interpreter after a long-forgotten debugging session. Full root compromise on Linux rarely needs an exotic kernel zero-day—it comes from quiet permission drift piling up across `SUID` bits, POSIX capabilities, `sudoers` drop-ins, and scheduled jobs.

![Suisei Intro](/assets/images/natas/suipad.gif)

---

## How the Kernel Evaluates Privilege Transitions

Inside the Linux kernel (`struct cred`), every running process tracks separate identity fields: the **real UID** (`ruid`, who launched the process), the **effective UID** (`euid`, checked on file and syscall authorization), the **saved set-user-ID** (`suid`, used when dropping and restoring privileges), the **filesystem UID** (`fsuid`, used specifically for VFS permission checks and usually matching `euid`), and a **capabilities** bitmask (`cap_permitted`, `cap_effective`, `cap_inheritable`, `cap_bset`). Alongside `struct cred`, PAM sets an immutable **audit UID** (`auid`, visible in `/proc/self/loginuid`) at initial SSH or console login so `auditd` can trace root commands back to the original human session even after `sudo` or `su` shifts `euid` to `0`.

When a user executes a binary through `execve()`, the kernel inspects both mode bits (`04000` SUID / `02000` SGID) and the `security.capability` extended attribute:

```text
execve("/usr/local/bin/helper")
   │
   ├── Interpreted script (#!)? ──▶ Kernel ignores SUID/SGID (avoids TOCTOU race)
   │
   └── Compiled ELF binary:
         ├── Has SUID root or file capability?
         │     ├── Sets new euid / cap_effective in struct cred
         │     └── Sets AT_SECURE = 1 in ELF auxiliary vector
         │           └── ld.so strips LD_PRELOAD, LD_LIBRARY_PATH, etc.
         └── Normal binary -> keeps caller's unprivileged creds
```

Two details here trip up beginners. First, Linux intentionally **ignores SUID/SGID on `#!` scripts** (`binfmt_script`) because an attacker could swap the script file between the kernel reading the shebang line and the interpreter opening the script. Second, `AT_SECURE=1` causes `ld.so` to sanitize `LD_PRELOAD` and `LD_LIBRARY_PATH` automatically whenever `ruid != euid` or file capabilities elevate `cap_permitted`—so privilege bugs in compiled binaries usually come from `RPATH`/`RUNPATH` misconfigurations, `system()` calls relying on `$PATH`, or unsafe logic rather than trivial `LD_PRELOAD` injection.

---

## Hunting Unpackaged SUID and SGID Binaries

A fast discovery pass skips virtual filesystems (`/proc`, `/sys`, `/dev`) with `-xdev` and cross-checks every hit against the distribution's package database (`dpkg -S` on Debian/Ubuntu, `rpm -qf` on RHEL/Fedora) so custom or modified binaries stand out immediately:

```bash
# Enumerate SUID/SGID files on real filesystems only
find / -xdev \( -perm -4000 -o -perm -2000 \) -type f -printf '%m %u:%g %p\n' 2>/dev/null

# Sample output on a lab host
4755 root:root /usr/bin/sudo
4755 root:root /usr/bin/passwd
4755 root:root /usr/local/bin/backup-helper   # Not from a distro package!

# Verify whether the suspicious binary belongs to an installed package
dpkg -S /usr/local/bin/backup-helper
# dpkg-query: no path found matching pattern /usr/local/bin/backup-helper
```

Any custom binary missing from the package manager deserves inspection with `readelf -d /usr/local/bin/backup-helper` (checking `RPATH` or `RUNPATH` entries for writable directories or `$ORIGIN`), `ldd`, and `strings`. In lab-built SUID wrappers, the classic mistake is calling `system("tar -czf ...")` or `popen()` without an absolute binary path or environment sanitization (`clearenv()`), allowing an unprivileged user to prepend a malicious `tar` script in `$PATH` and inherit the wrapper's `euid=0` inside `/bin/sh -c`. Prefer `execve()` with hardcoded paths, or drop the custom binary altogether in favor of a scoped systemd service unit.

---

## File Capabilities: Granular Privileges That Still Bite

Rather than granting all-or-nothing `euid=0` via SUID, POSIX file capabilities store fine-grained privileges in `security.capability` extended attributes (`e` = effective, `p` = permitted, `i` = inheritable). While narrower in theory, assigning certain capabilities to general-purpose tools or runtimes still yields full root:

- `cap_setuid`: Lets the process call `setuid(0)` directly.
- `cap_dac_read_search`: Bypasses file-read and directory-search DAC checks across the filesystem (exposing `/etc/shadow` and root SSH keys).
- `cap_chown` / `cap_fowner`: Allows reassigning ownership of `/etc/sudoers` or `/etc/passwd`.
- `cap_sys_ptrace` / `cap_sys_admin`: Permits attaching to root processes or mounting filesystems.

```bash
# Recursively inspect file capabilities across the host
getcap -r / 2>/dev/null

# Realistic output showing expected vs. dangerous capabilities
/usr/bin/ping cap_net_raw=ep
/usr/bin/mtr-packet cap_net_raw=ep
/usr/bin/python3.11 cap_setuid=ep        # Critical finding: unrestricted UID 0 transition
/usr/local/bin/log-reader cap_dac_read_search=ep
```

Remove dangerous capabilities with `sudo setcap -r /usr/bin/python3.11`. When a daemon genuinely needs one privilege (such as binding port `443` without root), prefer systemd's `AmbientCapabilities=CAP_NET_BIND_SERVICE` inside its unit file instead of attaching `setcap` globally to a shared binary on disk.

---

## Sudoers and Cron Hygiene (and the `noexec` Edge Case)

Running `sudo -l` shows what a user can execute under elevated rights. Two patterns dominate real audits: allowing `NOPASSWD` on tools with built-in subshells or file-write primitives (`less`, `vim`, `find`, `awk`, `env`), and leaving unanchored wildcards in arguments (like `/bin/tar -czf /var/backups/app.tar.gz *`, which enables `--checkpoint=1 --checkpoint-action=exec=...` flag injection).

```text
# RISKY /etc/sudoers.d/support-ops (wildcard + pager shell escape)
svc_ops ALL=(root) NOPASSWD: /usr/bin/less /var/log/app/*

# HARDENED /etc/sudoers.d/support-ops
Defaults!/usr/bin/journalctl noexec
Defaults env_reset, secure_path="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
svc_ops ALL=(root) NOPASSWD: /usr/bin/journalctl -u app.service --no-pager -n 100
```

Validate every drop-in with `visudo -cf /etc/sudoers.d/support-ops` before saving. Keep one subtle `sudoers` limitation in mind: `Defaults noexec` works by preloading `sudo_noexec.so` via `LD_PRELOAD` to block `execve()`. It stops interactive shell escapes in dynamically linked pagers like `less`, **but** statically linked binaries, setuid helpers, and interpreters (`python3`, `perl`) that alter files using direct `open()`/`write()` syscalls bypass `noexec` completely.

For cron jobs in `/etc/crontab` and `/etc/cron.d/*`, check both `PATH=` ordering and target script ownership—any directory on cron's `PATH` or script with `0664` permissions owned by a non-root group gives that group scheduled root execution. Watch out for one subtle distribution quirk too: on Debian and Ubuntu, `run-parts` (which drives `/etc/cron.daily` and `/etc/cron.hourly`) silently ignores filenames containing dots such as `backup.sh`, whereas `/etc/cron.d/*` requires a sixth username field and strict `0644` `root:root` permissions on the drop-in file itself. Even when `cronie` or `vixie-cron` refuses to parse a group-writable `/etc/cron.d` drop-in directly, it happily executes a `0775` helper script referenced *inside* a `0644` cron definition—so always audit both the cron entry and every script or binary path it invokes.

---

## Baseline Drift Verification

After remediating a host, capture a deterministic snapshot so unexpected permission or binary changes surface immediately:

```bash
#!/usr/bin/env bash
set -euo pipefail

AUDIT_DIR="/var/log/priv-audit"
mkdir -p "$AUDIT_DIR"

{
  echo "=== SUID/SGID ==="
  find / -xdev \( -perm -4000 -o -perm -2000 \) -type f -printf '%m %u:%g %p\n' 2>/dev/null | sort
  echo "=== CAPABILITIES ==="
  getcap -r / 2>/dev/null | sort
  echo "=== SUDOERS HASHES ==="
  sha256sum /etc/sudoers /etc/sudoers.d/* 2>/dev/null || true
  echo "=== WORLD-WRITABLE CRON TARGETS ==="
  find /etc/cron* /var/spool/cron -perm -002 -ls 2>/dev/null
} > "${AUDIT_DIR}/baseline-$(date +%F).txt"
```

Diffing today's output against a clean baseline turns privilege auditing from a reactive lab checklist into continuous host verification.

Keep your permissions tight and your baselines clean — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
