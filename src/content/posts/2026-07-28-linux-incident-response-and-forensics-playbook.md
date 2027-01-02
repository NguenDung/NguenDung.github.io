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
readingTime: 5
---

An EDR alert fires for an outbound TLS beacon from `www-data` on a production Debian node, and the on-call engineer's first reflex is `kill -9` or a fast reboot. Five seconds later, the unlinked ELF binary in RAM is gone, the open TCP socket table is wiped, and the only evidence left on disk is a truncated log line. On a compromised Linux host, the first 15 minutes decide whether you recover the actual implant and entry vector or spend the next two days guessing.

![Suisei Intro](/assets/images/formulaone/suipad.gif)

---

## Volatility Order on a Live Kernel

Following RFC 3227 principles on Linux means collecting from the most ephemeral state down to durable disk artifacts—and **never rebooting** before volatile telemetry is safely off-box:

```text
[1. RAM & Kernel State]    ──▶  avml / LiME dump, /proc/modules, /proc/net/* sockets
        │
[2. Process & Descriptors] ──▶  /proc/<pid>/{exe,maps,cmdline,environ,fd}
        │
[3. Ephemeral Filesystems] ──▶  /dev/shm, /tmp, /var/tmp, /run (tmpfs)
        │
[4. Disk & Persistence]    ──▶  systemd units, PAM, ld.so.preload, SSH keys, journald, dpkg/rpm
```

Why this exact order? A modern Linux payload often never touches persistent ext4 storage at all, or deletes itself immediately after `execve` while the kernel holds the inode open via reference counting. Once that final file descriptor closes—either because you killed the process or bounced the VM—the anonymous memory pages (`memfd_create`) and unlinked inode blocks become unrecoverable.

When host criticality justifies full RAM capture, run `avml` (Acquire Volatile Memory for Linux) or `LiME` first so memory forensics tools like Volatility 3 can reconstruct kernel task lists, loaded hidden modules, and bash/Python buffers. Always record `uname -r` and kernel build metadata alongside the dump, because Volatility 3 needs matching Intermediate Symbol Format (ISF) tables for that exact kernel release.

---

## Why Compromised Userland Tools Lie

Two operational habits routinely derail early Linux triage:

1. **Trusting host binaries blindly:** Userland rootkits loaded via `/etc/ld.so.preload` hook `readdir()`, `fopen()`, or `getdents64` wrappers inside `libc` so `ps`, `ls`, and `ss` silently omit attacker PIDs and ports. Kernel-level LKM rootkits go further by filtering `/proc` directory listings directly. Cross-check `ps` against raw `/proc/[0-9]*` counts, compare `lsmod` against `/sys/module`, and remember that `/proc/net/tcp` exposes raw kernel socket tables directly in little-endian hexadecimal (even if `ss` or `netstat` is trojaned). When integrity is in doubt, run statically linked response binaries mounted from a read-only forensics share.
2. **Terminating PIDs before imaging `/proc/<pid>`:** Even when a binary was unlinked from `/dev/shm` or `/tmp`, the kernel keeps its full ELF image accessible via `/proc/<pid>/exe`. Copying that magic symlink *before* `kill` recovers the exact binary for reverse engineering, while reading `/proc/<pid>/environ` often reveals injected proxy variables or loader tricks.

---

## Stage 1: Volatile Evidence Collection

Create a locked-down collection directory (`0700`), record UTC timestamps, and immediately sweep `/proc/[0-9]*/exe` for `(deleted)` or `memfd:` fileless mappings:

```bash
OUT="/var/tmp/ir_$(hostname -s)_$(date -u +%Y%m%dT%H%M%SZ)"
install -d -m 0700 "$OUT"

uname -a > "$OUT/uname.txt"
ps auxwwf > "$OUT/ps.txt"
ss -tulpena > "$OUT/sockets.txt"
lsmod > "$OUT/lsmod.txt"
last -aF > "$OUT/logins.txt"

# Spot processes running unlinked disk binaries or anonymous memfd_create payloads
ls -la /proc/[0-9]*/exe 2>/dev/null | grep -E '\(deleted\)|memfd:' > "$OUT/deleted_or_memfd.txt"
sha256sum "$OUT"/*.txt > "$OUT/MANIFEST.sha256"
```

When `deleted_or_memfd.txt` catches a hit like this:

```text
lrwxrwxrwx 1 www-data www-data 0 Aug 05 03:14 /proc/18422/exe -> /dev/shm/.kworker (deleted)
```

Do not kill `18422` yet. Freeze or preserve its artifacts first (`cp /proc/18422/exe "$OUT/18422.elf"`, plus `maps`, `cmdline`, and `fd` listing via `ls -la /proc/18422/fd > "$OUT/18422_fds.txt"`). Inspecting `maps` reveals injected `.so` libraries or `rwxp` anonymous JIT/shellcode regions, while `fd` shows every hidden log file, Unix socket, or C2 connection that PID holds open. Also check `mount` and `df -h` for hidden `tmpfs` mounts or bind-mounts masking `/proc/<pid>` entries.

---

## Stage 2: Persistence Sweep Beyond `crontab -l`

Stopping at `crontab -l` misses almost every post-2020 Linux intrusion. Attackers favor `systemd` units, drop-in overrides, `LD_PRELOAD` hijacks, PAM backdoors, and forced-command SSH keys. Run a unified sweep alongside package checksum verification:

```bash
# 1. Inspect recently created/modified systemd units, timers, and drop-in overrides
find /etc/systemd/system /lib/systemd/system /usr/local/lib/systemd /home/*/.config/systemd -type f -mtime -14 -ls 2>/dev/null

# 2. Check cron/at spools, dynamic linker preloads, and SSH authorized_keys
ls -la /etc/cron* /var/spool/cron/crontabs /etc/ld.so.preload 2>/dev/null
grep -rnH . /home/*/.ssh/authorized_keys /root/.ssh/authorized_keys 2>/dev/null

# 3. Verify installed package binaries against distro checksums (Debian/Ubuntu; use rpm -Va on RHEL)
dpkg -V 2>/dev/null | grep -E '^\?\?5'
```

Typical red flags in this output include rogue units masquerading under system-like names, unexpected keys, or modified authentication libraries:

```text
-rw-r--r-- 1 root root 248 Aug 05 02:51 /etc/systemd/system/sys-telemetry.service
/root/.ssh/authorized_keys:2:ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI... ops-backup@external
??5??????   /lib/x86_64-linux-gnu/security/pam_unix.so
```

Note that `dpkg -V` or `rpm -Va` normally flags configuration files (`c` marker on `/etc/*`), so focus specifically on modified executables and shared objects under `/usr/bin`, `/usr/sbin`, and `/lib/*/security/`. A modified `pam_unix.so` or rogue `pam_exec.so` line inside `/etc/pam.d/sshd` lets an attacker harvest every valid login password in plaintext or authenticate with a backdoor passphrase. Likewise, inspect `/etc/systemd/system-generators/`, `/etc/udev/rules.d/`, and `~/.ssh/rc`—all three trigger code execution cleanly without appearing in basic `crontab -l` checks.

If deleting or inspecting a suspicious file fails with `Operation not permitted` even as `root`, check `lsattr` for immutable (`+i`) or append-only (`+a`) extended attributes. During timeline reconstruction, compare `stat` MACB timestamps carefully: attackers who run `touch` to backdate `mtime` onto an older system binary forget that `ctime` (inode metadata change) still updates in the kernel and cannot be forged from userspace without raw block-device writes—making `mtime < ctime` anomalies on binaries a classic timestomping giveaway.

---

## Turning Triage Hits into Durable Telemetry (Sigma)

After containment, encode what you observed into SIEM detections backed by `auditd` `EXECVE` or eBPF sensor logs (`Tracee`, `Falco`, `osquery`). Note that `auditd` hex-encodes `PROCTITLE` strings whenever arguments contain spaces or non-printable bytes—run `ausearch -i -k exec_hunt` during investigations so the kernel audit log decodes raw command strings cleanly alongside `auid` (the original login UID before `sudo` or privilege escalation) and `ppid`:

```yaml
title: Execution From Shared Memory or Anonymous Memfd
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

## Containment & Clean Recovery Protocol

- **Quarantine at the network boundary first:** Apply a host `nftables` or cloud security-group rule dropping all inbound and outbound traffic except established SSH/SFTP to your dedicated forensics bastion (`ip saddr <bastion_ip> tcp dport 22 accept; drop`) before stopping suspicious processes.
- **Ship immutable evidence off-box:** Hash and copy `$OUT`, `/var/log/auth.log*`, `/var/log/audit/audit.log*`, and `journalctl --since -14d -o json` to write-once evidence storage, recording the SHA-256 manifest out-of-band.
- **Rotate every reachable credential:** Assume compromise of any secret readable from the host—SSH host keys, TLS private keys, `.env` database credentials, cloud IMDS instance role credentials, and CI deploy tokens.
- **Rebuild from clean artifacts:** Never declare a rooted Linux server "clean" after deleting a rogue systemd file. Terminate and redeploy from verified golden images and Infrastructure-as-Code templates, then re-verify with the same persistence sweep.

**Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/re/sui.gif)
