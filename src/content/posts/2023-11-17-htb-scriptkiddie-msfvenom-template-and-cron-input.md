---
title: "HTB — ScriptKiddie: Input Sanitization in Web Wrappers & Log-Parsing Scripts"
description: "Never passing untrusted log lines into unquoted shell evaluation pipelines — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-12-18"
slug: "htb-scriptkiddie-msfvenom-template-and-cron-input"
category: "Linux"
series: "hackthebox"
seriesOrder: 26
difficulty: "Beginner"
tags: ["hackthebox", "linux", "command-injection", "bash-cli"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 6
---

Most engineers assume that setting `shell=False` in Python closes the book on command injection. **HTB — ScriptKiddie** is a sharp reminder of why that assumption breaks down in real systems: your web tier can build a clean argument vector and still get compromised if the downstream CLI binary feeds untrusted file metadata into a shell, or if a background log processor stitches that output back into `sh -c`.

![Suisei Intro](/assets/images/manpage/suipad.gif)

---

## Where Trust Breaks Across Two Subprocess Boundaries

ScriptKiddie chains two distinct execution surfaces that share the same architectural flaw—passing untrusted bytes into a parser that expects trusted syntax:

```text
[1] Web Upload (.apk) ─▶ Flask (argv list, shell=False) ─▶ msfvenom -x
                                                               │
                                         parses X.509 CN via sh ┘ (kid shell)
                                                               │
[2] Crafted log line  ─▶ /home/kid/logs/hackers ◀──────────────┘
                                │
                    cut -d' ' -f3- ─▶ sh -c "nmap ... ${ip}" (pwn shell)
```

1. **Web-to-CLI template ingestion (`msfvenom`):** A Flask app accepts an OS choice, `LHOST`, `LPORT`, and an optional Android APK template, then runs `msfvenom -x <uploaded.apk>`. Under **CVE-2020-7384**, `msfvenom`'s APK template handler extracted the signing certificate's Distinguished Name (`DName` / `CN`) and interpolated it into a shell command without quoting. Even though Flask never invoked `/bin/sh`, delegating an untrusted archive to a complex binary wrapper transferred trust straight into that tool's internal parser.
2. **Asynchronous log parser (`scanlosers.sh`):** Once on the host as `kid`, a scheduled/watched script reads `/home/kid/logs/hackers`, slices the third space-delimited field with `cut`, and interpolates the result inside `sh -c "..."` as the `pwn` user.

---

## Inside the APK Template Parser & Option-Injection Traps

Why does an APK signing certificate break a command-line wrapper? Android APKs are standard ZIP archives whose `META-INF/*.RSA` (or `.DSA`) PKCS#7 signature block carries an X.509 certificate subject string (`CN=...`, `OU=...`, `O=...`). When `msfvenom -x` inspects a template to extract certificate fields for re-signing the rebuilt APK with `jarsigner`, an unpatched version calls `keytool -printcert` and passes the parsed `Owner:` line into a Ruby shell string without escaping—turning a literal `CN='$(...)'` inside the certificate into executed commands under the web service user. You can safely inspect an APK's signing subject during triage with `keytool -printcert -jarfile template.apk`, which demonstrates how arbitrary punctuation lives legally inside valid X.509 attributes.

That failure mode highlights two subtler wrapper pitfalls that appear far outside Metasploit:

- **Downstream binary parsers are part of your attack surface:** ImageMagick (`mvg` and delegate rules), `ffmpeg`, `pdftotext`, `exiftool`, and archive utilities routinely spawn helper binaries or evaluate format strings internally. Dropping `shell=False` in Python prevents Python from spawning `/bin/sh`, yet it does nothing to sandbox what the child binary executes next.
- **Argument / option injection survives `shell=False`:** Even when a shell is never spawned, passing an unvalidated string like `--script=http-fetch` or `-iL /etc/shadow` into `nmap` lets an attacker hijack tool behavior unless input format is strictly validated and `--` terminates option parsing before any positional value.

---

## Why Log-Parsing Pipelines Collapse Under `sh -c`

On the privilege-escalation side, the background script models a very common ops anti-pattern: reading a log file writable by one service account and building a command string for another user, often triggered on file modification via `incron` or a short `cron` interval:

```bash
#!/bin/bash
# VULNERABLE PATTERN: Never evaluate untrusted log fields inside sh -c
LOG_FILE="/home/kid/logs/hackers"

cat "$LOG_FILE" | cut -d' ' -f3- | sort -u | while read -r ip; do
    sh -c "nmap --top-ports 10 -oN /home/pwn/recon/${ip}.nmap ${ip} 2>&1 >/dev/null"
done
```

Consider what happens when a log line contains shell metacharacters instead of an IP address:

```text
2023-12-18 14:02:11 ;id >/tmp/check;#
```

Because `cut -d' ' -f3-` preserves everything from column three to the end of the line, `${ip}` expands inside `sh -c` to `;id >/tmp/check;#`. Bash parses `;` as a command separator, runs `id`, and `#` comments out the trailing `2>&1 >/dev/null`. Even replacing `;` with a regex blocklist fails in practice: attackers simply switch to `$IFS` instead of spaces, `$(...)` command substitution, embedded newlines, or backticks. Worse still, if multiple writers append while `incron` fires on `IN_CLOSE_WRITE`, concurrent runs without a lockfile can process partial lines or collide on output filenames.

---

## Allowlist-First Subprocess Hardening in Python and Bash

In the web tier, eliminate user-supplied binary templates altogether—map a short identifier to an immutable server-side file—and validate every scalar parameter by type before passing an argument array with `shell=False`:

```python
import ipaddress
import subprocess
from pathlib import Path

# Immutable allowlist of vetted server-side templates (no user uploads)
TEMPLATES = {
    "demo_calc": Path("/opt/app/templates/demo_calc.apk"),
    "demo_notes": Path("/opt/app/templates/demo_notes.apk"),
}
ALLOWED_OS = {"linux", "windows"}
PORT_MIN, PORT_MAX = 1024, 65535


def run_safe_tool(target_os: str, host: str, port_raw: str, template_key: str) -> str:
    if target_os not in ALLOWED_OS:
        raise ValueError("Unsupported target OS")

    # Strict IPv4 validation blocks shell metacharacters, IPv6 zone IDs, and leading dashes
    validated_ip = str(ipaddress.IPv4Address(host.strip()))

    port = int(port_raw)
    if not (PORT_MIN <= port <= PORT_MAX):
        raise ValueError("Port out of permitted range")

    template_path = TEMPLATES.get(template_key)
    if template_path is None or not template_path.is_file():
        raise ValueError("Invalid template selection")

    cmd = [
        "/usr/bin/env",
        "tool-runner",
        "--os", target_os,
        "--host", validated_ip,
        "--port", str(port),
        "--template", str(template_path),
    ]
    result = subprocess.run(cmd, shell=False, capture_output=True, text=True, timeout=15, check=True)
    return result.stdout
```

Notice the use of `ipaddress.IPv4Address` rather than generic `ip_address`: if downstream tools do not expect bracketed IPv6 or `%eth0` interface zone IDs, restricting to exact IPv4 prevents parser mismatches between Python and the binary.

For the background log parser, strip out `sh -c`, prevent concurrent race conditions with `flock`, read raw lines with `IFS= read -r` (so leading/trailing spaces and backslashes are not mangled), validate strict IPv4 octets, and pass `--` before `"$candidate"`:

```bash
#!/usr/bin/env bash
set -euo pipefail

LOG_FILE="/var/log/app/scanners.log"
OUT_DIR="/var/lib/scanner-audit/reports"
IPV4_RE='^((25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])$'

mkdir -p "$OUT_DIR"

exec 9>"/run/lock/scan-audit.lock"
flock -n 9 || exit 0

while IFS= read -r raw_line; do
    read -r _ _ candidate _ <<< "$raw_line" || continue

    if [[ ! "$candidate" =~ $IPV4_RE ]]; then
        logger -t scan-audit "Rejected malformed log entry: ${candidate:0:64}"
        continue
    fi

    /usr/bin/nmap --top-ports 10 -Pn -n -oN "${OUT_DIR}/${candidate}.nmap" -- "$candidate" >/dev/null 2>&1 || true
done < "$LOG_FILE"
```

---

## Verifying Input Rejection & Detecting Shell-Out Abuse

Validate the parser against both legitimate addresses and realistic bypass attempts (`$IFS`, subshells, out-of-range octets) before shipping:

```bash
cat <<'EOF' > /tmp/test_scanners.log
2023-12-18 14:00:00 127.0.0.1
2023-12-18 14:01:00 ;touch${IFS}/tmp/pwned;#
2023-12-18 14:02:00 $(id)
2023-12-18 14:03:00 999.999.999.999
EOF

IPV4_RE='^((25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])$'
while IFS= read -r raw_line; do
    read -r _ _ candidate _ <<< "$raw_line" || continue
    if [[ "$candidate" =~ $IPV4_RE ]]; then
        echo "[ALLOW] $candidate"
    else
        echo "[BLOCK] $candidate"
    fi
done < /tmp/test_scanners.log
```

In production, pair these code fixes with three operational controls so one parser bug never cascades across user boundaries:

- **Privilege & filesystem isolation:** Run the web app and any log-processing daemon under separate unprivileged systemd units (`ProtectSystem=strict`, `PrivateTmp=yes`, `NoNewPrivileges=yes`), and never let a web service account write directly into a directory consumed by a higher-privileged job without strict schema validation.
- **Keep wrapper dependencies patched & pinned:** Whenever a backend invokes external tools such as `msfvenom`, `apktool`, `ffmpeg`, or `ImageMagick`, pin versions in container images, strip unused delegates, and treat every uploaded file as hostile input to that binary.
- **Process telemetry & CI linting:** Flag `sh -c` or `eval` with variable interpolation in shell scripts during code review, and monitor `auditd` `execve` events for web-tier or cron accounts unexpectedly spawning `/bin/sh`, `keytool`, or outbound network sockets.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/ai/ai.gif)
