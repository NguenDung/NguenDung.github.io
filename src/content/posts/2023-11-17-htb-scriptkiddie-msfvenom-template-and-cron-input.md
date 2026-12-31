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
readingTime: 5
---

Yahallo~! **SuiiKawaii** here! 💙☄️ **HTB — ScriptKiddie** is one of the best beginner Linux boxes for understanding why *wrapping* CLI tools inside a web app or a background log-parsing script is harder than it looks. Both stages fail for the exact same reason: untrusted bytes cross straight into shell or third-party parser evaluation.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## Dual-Boundary Breakdown: Web Wrappers & Cron Parsers

**ScriptKiddie** exposes two independent command-execution surfaces:

1. **Web-to-CLI wrapper (`msfvenom` template ingestion):** A Flask frontend accepts an OS/payload choice, an LHOST/LPORT, and an optional APK template file, then invokes `msfvenom -x <uploaded.apk>`. Historically, `msfvenom`'s APK template injection path (CVE-2020-7384) passed the APK's X.509 certificate `DName` / `CN` field into a shell command without sanitization. Even if the Flask app never calls `shell=True`, passing an untrusted binary archive to an unpatched CLI tool delegates trust to that tool's internal parsers.
2. **Background log parser (`scanlosers.sh`):** Once on the box, a cron or `incron`-triggered script watches a log file writable by the web user (`kid`). The script splits each line with `cut` and feeds the extracted field into `sh -c "..."`, letting any crafted log entry inject shell commands as the `pwn` user.

---

## Why Log-Parsing Pipelines Break on Unquoted Evaluation

Consider a typical fragile log-watcher pattern that reads a line from a shared log file and builds a command string for `sh -c`:

```bash
#!/bin/bash
# VULNERABLE PATTERN: Never evaluate untrusted log fields inside sh -c
LOG_FILE="/home/kid/logs/hackers"

cat "$LOG_FILE" | cut -d' ' -f3- | sort -u | while read -r ip; do
    sh -c "nmap --top-ports 10 -oN /home/pwn/recon/${ip}.nmap ${ip} 2>&1 >/dev/null"
done
```

Look closely at what happens if a user (or web form) writes a line like:

```text
2023-12-18 14:02:11 ;id >/tmp/check;#
```

`cut -d' ' -f3-` extracts `;id >/tmp/check;#`. When `sh -c` interpolates `${ip}`, Bash parses the semicolon as a command separator, executes `id`, and comments out the rest of the line. Even without `sh -c`, unquoted `$ip` or passing user input directly into `nmap` / `msfvenom` flags opens argument-injection paths (such as `--script` or `-iL`).

---

## Safe Subprocess Execution in the Web Wrapper

Fixing the web frontend requires two defenses working together: **never accept arbitrary binary templates from untrusted users** (use immutable server-side templates identified by key), and **validate every parameter strictly before passing an argument array with `shell=False`**.

```python
import ipaddress
import re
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

    # Strict canonical IP validation prevents flag or shell injection
    validated_ip = str(ipaddress.ip_address(host.strip()))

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

Notice how there is no regex blocklist trying to guess "bad characters" like `;`, `|`, or `` ` ``. Blocklists always miss edge cases (like newlines, `$IFS`, or tool-specific flags). Allowlisting valid types (`ipaddress.ip_address`, integer bounds, fixed dictionary keys) eliminates the entire class of injection bugs.

---

## Hardening the Log-Parsing Script

For the background log parser, eliminate `sh -c` completely, read lines safely with `IFS= read -r`, validate IPv4 syntax with Bash's built-in `=~` regex operator, and pass arguments as quoted array elements using `--` so a leading `-` cannot be interpreted as a CLI flag:

```bash
#!/usr/bin/env bash
set -euo pipefail

LOG_FILE="/var/log/app/scanners.log"
OUT_DIR="/var/lib/scanner-audit/reports"
IPV4_RE='^([0-9]{1,3}\.){3}[0-9]{1,3}$'

mkdir -p "$OUT_DIR"

# Lock to prevent overlapping cron/incron runs
exec 9>"/run/lock/scan-audit.lock"
flock -n 9 || exit 0

while IFS= read -r raw_line; do
    # Extract the 3rd whitespace-delimited field safely
    read -r _ _ candidate _ <<< "$raw_line" || continue

    if [[ ! "$candidate" =~ $IPV4_RE ]]; then
        logger -t scan-audit "Rejected malformed log entry: ${candidate:0:64}"
        continue
    fi

    # Double-quoted variables + '--' stop option parsing; zero subshell eval
    /usr/bin/nmap --top-ports 10 -Pn -n -oN "${OUT_DIR}/${candidate}.nmap" -- "$candidate" >/dev/null 2>&1 || true
done < "$LOG_FILE"
```

---

## Operational Verification

Test the hardened script locally against a synthetic log file containing both a valid loopback IP and a classic injection payload to confirm zero unintended execution:

```bash
# Dry-run parser validation against synthetic normal & malicious log lines
cat <<'EOF' > /tmp/test_scanners.log
2023-12-18 14:00:00 127.0.0.1
2023-12-18 14:01:00 ;touch_/tmp/pwned;#
2023-12-18 14:02:00 $(id)
EOF

while IFS= read -r raw_line; do
    read -r _ _ candidate _ <<< "$raw_line" || continue
    if [[ "$candidate" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
        echo "[ALLOW] $candidate"
    else
        echo "[BLOCK] $candidate"
    fi
done < /tmp/test_scanners.log
# Output:
# [ALLOW] 127.0.0.1
# [BLOCK] ;touch_/tmp/pwned;#
# [BLOCK] $(id)
```

---

## Key Defensive Takeaways

- **Treat downstream CLI parsers as untrusted:** Even with `shell=False`, passing user-controlled archive files (APKs, PDFs, images) to complex CLI tools can trigger parser-level command execution. Keep tools patched and accept only vetted server-side templates.
- **Never assemble commands with `sh -c` or `eval`:** In Bash, always pass parameters as properly quoted variables (`"$var"`) or arrays (`"${args[@]}"`), and validate against strict formats (`ipaddress` / regex allowlists) before execution.
- **Separate log writers from privileged readers:** A file writable by a web service account (`kid`) should never dictate execution paths for a separate service user (`pwn`) without strict schema validation and sandboxing.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
