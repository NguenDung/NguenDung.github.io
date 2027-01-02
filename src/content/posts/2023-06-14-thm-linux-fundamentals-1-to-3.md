---
title: "TryHackMe — Linux Fundamentals 1–3"
description: "Core Linux command-line notes from TryHackMe's Linux Fundamentals trilogy: navigation, file permissions, SSH, process inspection, cron jobs, and system logs."
pubDate: "2023-07-10"
slug: "thm-linux-fundamentals-1-to-3"
category: "Linux"
series: "tryhackme"
seriesOrder: 1
difficulty: "Beginner"
tags: ["tryhackme", "linux", "bash-cli", "permissions", "ssh", "cron"]
officialUrl: "https://tryhackme.com/room/linuxfundamentalspart1"
comments: true
readingTime: 5
---

Almost everyone learning Linux hits the same two early surprises: setting a directory to `rw-` (`0600`) and getting `Permission denied` on `cd`, or trying to filter a file back into itself (`grep pattern app.log > app.log`) and watching the shell wipe the file to zero bytes before `grep` even opens it. TryHackMe's **Linux Fundamentals 1–3** trilogy is worth slowing down for because it builds the underlying filesystem, process, and automation mental model behind those behaviors—the exact reflexes you rely on in every lab and defensive host audit afterward.

![Suisei Linux](/assets/images/bandit/suipad.gif)

---

## Shell Redirection, Pipes, and File Descriptors

Part 1 focuses on navigating the tree and composing small tools via standard streams: file descriptor `0` (**stdin**), `1` (**stdout**), and `2` (**stderr**). When scanning an unfamiliar host, separating valid hits from permission errors keeps output readable:

```bash
# Find configuration files quietly by discarding stderr (FD 2)
find /etc /var /home -type f -name "*.conf" 2>/dev/null | head -n 10

# Search recursively for SSH logins without mixing errors into stdout
grep -rn "Accepted password" /var/log/ 2>/dev/null
```

Two subtle edge cases trip up newcomers immediately:

- **Truncation timing:** The shell opens and truncates `>` targets *before* executing the command on the left. Running `sort hosts.txt > hosts.txt` empties `hosts.txt` before `sort` reads a single line; write to a temporary file or pipe into `tee` when transforming files safely.
- **Overwrite vs. append:** `>` truncates from byte zero (`O_WRONLY | O_CREAT | O_TRUNC`), whereas `>>` opens with `O_APPEND` so concurrent log writers do not clobber earlier entries.

---

## Inodes, Directory Traversal, and the 9-Bit Mode Mask

Part 2 covers identity switching (`su`, `sudo`), SSH (`ssh user@target`), and Linux discretionary access control (`rwxrwxrwx`). Permissions live on the file's **inode**, split across **User (owner)**, **Group**, and **Others**:

| Symbolic | Octal | Meaning on a Regular File | Meaning on a Directory |
|---|---|---|---|
| `rwx` | `7` | Read, modify, and execute as a program | List names, create/unlink entries, `cd` into it |
| `r-x` | `5` | Read and execute, no modifications | List names and traverse (`cd` / `stat`) |
| `rw-` | `6` | Read and write (configs, logs, notes) | Read/create filenames, **cannot traverse (`cd`)** |
| `r--` | `4` | Read-only | List filenames via `getdents64`, cannot open metadata |

That distinction between `r` and `x` on a directory is mechanical: `r` lets you read the directory's name-to-inode table, while `x` grants search/traversal permission to cross that directory and `stat()` or `open()` the inodes inside it.

```text
Process (uid, gid, supplementary groups)
   │
   ├─► Check parent dirs: requires 'x' bit on every path component
   │
   └─► Check target inode mode:
         uid == inode.uid  ──► evaluate owner bits  (rwx------)
         gid in groups     ──► evaluate group bits  (---rwx---)
         otherwise         ──► evaluate other bits  (------rwx)
```

Notice that Linux checks the **most specific matching class** rather than summing all three—if you own a file with mode `0004` (`-------r--`), you are denied read access because the owner bits (`---`) match first. Inspect ownership and modes with `ls -la` or `stat` before troubleshooting why a binary or key failed:

```bash
ls -la /home/tryhackme/
stat -c "%a %U:%G %n" ~/.ssh/id_ed25519
chmod 600 ~/.ssh/id_ed25519
```

OpenSSH explicitly `stat()`s private key files and refuses to load any key readable by group or world (`mode & 0077 != 0`), preventing accidental exposure under permissive `umask` defaults (`0022`). When inspecting shared temporary directories such as `/tmp`, look for the sticky bit (`drwxrwxrwt`, octal `1777`): without that `t` bit, any local user with write access to the directory could delete or replace another user's files regardless of individual file ownership.

---

## Process Trees, Systemd Units, and Cron Context

Part 3 transitions to live host inspection: listing processes (`ps auxf`), checking socket owners (`ss -tulpn`), querying service definitions (`systemctl status` / `systemctl cat`), and auditing scheduled **cron** jobs. Inspecting a unit with `systemctl cat` reveals its `User=`, `WorkingDirectory=`, and `ExecStart=` path before you touch a running daemon:

```bash
ps auxf --sort=-%mem | head -n 10
systemctl is-active ssh apache2
cat /etc/crontab
ls -la /etc/cron.d/ /etc/cron.hourly/
```

```text
# m h dom mon dow user  command
17 *  * * *   root    cd / && run-parts --report /etc/cron.hourly
0  2  * * *   backup  /usr/local/bin/rotate_logs.sh
```

Reading the five timing fields (`minute hour day-of-month month day-of-week`) tells you when a task fires and **which user account** runs it. Two real-world failure modes appear regularly here:

1. **Minimal environment:** Cron launches `/bin/sh` with a stripped `$PATH` (often `/usr/bin:/bin`). If a root cron job references an unqualified binary name while `/etc/crontab` declares a writable directory in `PATH=`, or invokes a script writable by a non-root group, any local user who can edit that target gains `root` execution on the next tick.
2. **Per-user vs. system crontabs:** `/etc/crontab` and `/etc/cron.d/*` include an explicit `user` column, whereas `crontab -l` edits user-scoped crontabs under `/var/spool/cron/crontabs/` without that field.

---

## Log Triage, Safe Transfers, and Host Hardening

Finally, Part 3 introduces `/var/log/` analysis and transferring lab artifacts. Reading raw logs directly—or querying `systemd-journald`—quickly surfaces failed SSH brute-force attempts, HTTP `404`/`500` scanner bursts, and cron execution errors:

```bash
# Inspect authentication and web logs on Debian/Ubuntu hosts
journalctl -u ssh --since "1 hour ago" --no-pager | tail -n 15
grep -E " 404 | 500 " /var/log/apache2/access.log | tail -n 10

# Copy logs over SSH or serve a temporary read-only folder locally
scp user@10.10.10.50:/var/log/apache2/access.log ./lab_access.log
python3 -m http.server 8000 --bind 127.0.0.1
```

Binding Python's built-in HTTP server to `127.0.0.1` avoids exposing local directories to an entire LAN; only bind to an isolated lab VPN interface briefly when needed and terminate it immediately with `Ctrl+C`.

In production, lock down these exact surfaces proactively:
- Enforce restrictive `umask 027` for service accounts and audit world-writable paths (`find / -xdev -type d -perm -0002 ! -perm -1000 2>/dev/null`).
- Restrict `cron` permissions (`chmod 600 /etc/crontab`, `/etc/cron.allow`) and alert via `auditd` (`-w /etc/crontab -p wa -k cron_mod`) whenever scheduled tasks change unexpectedly.
- Confirm your identity (`id`) and working directory (`pwd`) before modifying permissions or restarting units.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/utumno/sui.gif)
