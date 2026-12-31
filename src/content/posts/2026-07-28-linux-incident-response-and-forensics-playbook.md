---
title: "Linux Incident Response & Live Forensics Playbook"
description: "Structured field guide for triaging compromised Linux servers: volatile telemetry collection, process/socket verification, persistence hunting, and clean recovery."
pubDate: "2026-08-05"
slug: "linux-incident-response-and-forensics-playbook"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "linux", "forensics", "blue-team", "threat-hunting", "volatility", "cron"]
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ When a Linux server alerts on suspicious outbound beacons or unexpected privilege escalation, the first 15 minutes decide whether you recover full root-cause evidence or accidentally destroy it. This field playbook walks through **Linux live forensics and incident response** in strict order of volatility—preserving evidence first, hunting persistence systematically, and rebuilding cleanly.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Order of Volatility & Response Architecture

Following RFC 3227 principles on Linux, collect ephemeral state before touching disk artifacts or restarting services:

1. **Memory & Kernel State:** RAM image (via `avml` or `LiME` if available), loaded kernel modules (`/proc/modules`), and active network sockets.
2. **Process & Open File Descriptors:** Running processes (`ps`), command-line arguments, environment variables, and deleted-on-disk binaries still mapped in `/proc/<pid>/exe`.
3. **Ephemeral Filesystems:** `/dev/shm`, `/tmp`, `/var/tmp`, and `/run`.
4. **Persistent Configuration & Logs:** Systemd units, cron/at spools, SSH keys, PAM modules, `journald` / `/var/log/*`, and package integrity hashes.

**Critical rule:** Never reboot a suspected host to "clear" an attacker before capturing volatile telemetry—rebooting wipes active memory, fileless `memfd_create` payloads, and established C2 sockets.

---

## Common Triage Failure Modes

- **Killing processes too early:** Terminating an unknown PID with `kill -9` before copying `/proc/<pid>/exe` destroys the only copy of an unlinked binary.
- **Trusting compromised `$PATH` binaries:** User-space rootkits or `LD_PRELOAD` hooks can hide PIDs from `ps` or ports from `ss`. Cross-check `/proc` directly and prefer statically linked response binaries mounted read-only.
- **Stopping at `crontab -l`:** Modern Linux intrusions overwhelmingly favor `systemd` services/timers, `/etc/ld.so.preload`, SSH `authorized_keys`, or modified PAM shared objects over basic user crontabs.

---

## Live Triage & Persistence Hunting Commands

### 1. Capture Read-Only Volatile Snapshot

Create an isolated collection directory with restrictive permissions, record UTC timestamps, and look immediately for deleted executables or `memfd:` fileless mappings:

```bash
OUT="/var/tmp/ir_$(hostname -s)_$(date -u +%Y%m%dT%H%M%SZ)"
install -d -m 0700 "$OUT"

uname -a > "$OUT/uname.txt"
ps auxwwf > "$OUT/ps.txt"
ss -tulpena > "$OUT/sockets.txt"
lsmod > "$OUT/lsmod.txt"
last -aF > "$OUT/logins.txt"

# Flag running processes whose binary was deleted or backed by anonymous memfd
ls -la /proc/[0-9]*/exe 2>/dev/null | grep -E '\(deleted\)|memfd:' > "$OUT/deleted_or_memfd.txt"
sha256sum "$OUT"/*.txt > "$OUT/MANIFEST.sha256"
```

Example hit from `deleted_or_memfd.txt` confirming an active memory-resident binary:

```text
lrwxrwxrwx 1 www-data www-data 0 Aug 05 03:14 /proc/18422/exe -> /dev/shm/.kworker (deleted)
```

Before terminating PID `18422`, copy `/proc/18422/exe`, `/proc/18422/maps`, and `/proc/18422/cmdline` into `$OUT` so your malware/reverse-engineering team still gets the exact ELF sample!

### 2. Persistence & Integrity Sweep

Audit the common Linux survival mechanisms in a single pass and verify packaged binaries against the distro database (`dpkg -V` or `rpm -Va`):

```bash
# 1. Inspect recently modified systemd units and timers (last 14 days)
find /etc/systemd/system /lib/systemd/system /usr/local/lib/systemd -type f -mtime -14 -ls

# 2. Check cron, at jobs, ld.so.preload, and user SSH keys
ls -la /etc/cron* /var/spool/cron/crontabs /etc/ld.so.preload 2>/dev/null
grep -rnH . /home/*/.ssh/authorized_keys /root/.ssh/authorized_keys 2>/dev/null

# 3. Verify package binary checksums (Debian/Ubuntu)
dpkg -V 2>/dev/null | grep -E '^\?\?5'
```

Sample output highlighting a rogue systemd unit and unexpected forced-command key:

```text
-rw-r--r-- 1 root root 248 Aug 05 02:51 /etc/systemd/system/sys-telemetry.service
/root/.ssh/authorized_keys:2:ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI... ops-backup@external
```

### 3. Converting Findings into SIEM Detection (Sigma)

Once containment finishes, codify the observed TTP into durable telemetry (e.g., `auditd` `EXECVE` or eBPF process events):

```yaml
title: Execution From Shared Memory or Deleted Linux Binary
status: experimental
logsource:
  product: linux
  category: process_creation
detection:
  selection_shm:
    Image|startswith:
      - '/dev/shm/'
      - '/tmp/.'
  selection_memfd:
    Image|contains: 'memfd:'
  condition: selection_shm or selection_memfd
level: high
```

---

## Containment & Clean Recovery Checklist

- [ ] **Network Isolation First:** Quarantine the host via security group / host firewall (`nftables`/`iptables`) allowing only the forensics jump box—avoid pulling the plug until volatile data is saved.
- [ ] **Preservation:** Hash and ship `$OUT` plus `/var/log/auth.log*` / `journalctl --since -14d` off-box before touching disk files.
- [ ] **Credential Rotation:** Rotate *every* secret reachable from that host—SSH host/user keys, TLS private keys, database passwords, cloud IAM instance roles, and CI deploy tokens.
- [ ] **Rebuild Over Cleanup:** Replace compromised servers from verified golden images and patched IaC templates rather than trusting manual file deletion.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
