---
title: "TryHackMe — Pickle Rick: Web Recon Hygiene & Safe Command Execution"
description: "Eliminating debug command panels and auditing webroot comment leakage — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-09-18"
slug: "thm-pickle-rick-web-recon-and-shell-hygiene"
category: "Web"
series: "tryhackme"
seriesOrder: 21
difficulty: "Beginner"
tags: ["tryhackme", "web", "recon", "command-injection"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 5
---

When Apache serves a directory of PHP scripts, the browser only shows what the HTML DOM asks it to render—not what sits in raw response bodies, unlinked routes, or `/var/www/html`. **TryHackMe — Pickle Rick** looks playful on the surface, yet it pairs two mistakes that still turn routine web audits into full host compromises: leaving developer notes inside HTML source and trying to guard a shell execution panel with a string blocklist. Let's trace how both boundaries collapse under the hood and how to replace them cleanly.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## What Apache Serves vs. What the Browser Renders

A common misconception in early web development is treating anything absent from `<nav>` links as unreachable. In a standard Apache + `mod_php` deployment, every readable file inside `DocumentRoot` (`/var/www/html`) is routable directly over HTTP unless explicit `Require all denied` directives or routing middleware block it. Even when a page renders a clean 200 OK landing screen, the HTTP response body still ships every comment, hidden form field, and script path embedded in the template.

Inspecting the raw HTTP response with `curl` immediately surfaces artifacts invisible in the rendered page—an HTML comment containing a username, an unreferenced clue in `robots.txt`, and standalone PHP scripts (`login.php`, `portal.php`) sitting next to static assets:

```bash
$ curl -sS http://10.10.x.x/ | grep -n "<!--" -A 3
18:  <!--
19:    Note to self, remember username!
20:    Username: R1ckRul3s
21:  -->

$ curl -sS http://10.10.x.x/robots.txt
Wubbalubbadubdub

$ curl -sS -o /dev/null -w "%{http_code}\n" http://10.10.x.x/portal.php
200
```

Notice why `robots.txt` fails as a security boundary: it is a voluntary advisory file parsed only by compliant search crawlers. Worse, listing internal paths like `/admin` or `/staging` inside `robots.txt` acts as a public directory index for anyone running `curl` or a wordlisted path scan (`ffuf`, `gobuster`). In production codebases, the exact same leak pattern shows up in `.map` source maps, `.env.bak` copies, and forgotten `.git` directories deployed into the webroot.

---

## Inside `shell_exec()` and Why Blocklists Always Collapse

Once authenticated to `portal.php`, the application exposes a "Command Panel" that accepts user input and passes it to PHP's `shell_exec()` after rejecting a short list of forbidden keywords (`cat`, `more`, `head`, `tail`, `nano`). At first glance, filtering out file-reading binaries feels like a quick safeguard. In practice, it misunderstands what `shell_exec()` actually invokes:

```text
  Naive blocklist path:
  POST command ─▶ stripos($cmd, $blocked) ─▶ /bin/sh -c "$cmd" ─▶ arbitrary binaries + shell builtins

  Hardened allowlist path:
  POST action  ─▶ static dict lookup      ─▶ execve(argv[0], argv) ─▶ fixed binary, zero shell parsing
```

When PHP calls `shell_exec($cmd)`, `system($cmd)`, or backticks, it spawns a full POSIX shell subprocess via `/bin/sh -c "$cmd"` rather than executing a single binary directly. That extra shell layer makes keyword blocklists fundamentally unfixable:

```php
<?php
// Anti-pattern: checking raw substring literals before /bin/sh parses the string
$blocked = ["cat", "head", "tail", "more", "less", "vi", "nano"];
$cmd = $_POST["command"] ?? "";

foreach ($blocked as $word) {
    if (stripos($cmd, $word) !== false) {
        die("Command disabled to make it safe!");
    }
}
// Still forks /bin/sh -c with full metacharacter and quoting interpretation!
echo "<pre>" . htmlspecialchars(shell_exec($cmd)) . "</pre>";
```

Because `/bin/sh` performs quote removal, variable expansion, and command substitution *after* PHP checks the raw input string, several bypass classes emerge immediately:

- **Lexer & quoting tricks:** Writing `c''at`, `c""at`, or `c\at` fails PHP's literal substring match for `"cat"`, yet `/bin/sh` strips the empty quotes or backslash and resolves `/bin/cat`.
- **Alternative readers & shell builtins:** Dozens of standard utilities (`nl`, `tac`, `awk '{print}'`, `grep ""`, `strings`, `base64`) and pure shell redirection (`while read line; do echo "$line"; done < file`) read files without touching `cat`.
- **Command chaining:** Separators such as `;`, `&&`, `||`, `|`, and literal newlines (`\n`) let a benign prefix like `ls` chain into any second command.
- **The `escapeshellcmd()` misconception:** Even built-in PHP sanitizers like `escapeshellcmd()` frequently mislead developers—it escapes shell metacharacters across a whole string, which still permits flag injection (for example, passing `--checkpoint-action=exec=...` to `tar`) and argument splitting.

---

## Parameterized Subprocess Calls Without a Shell

If an internal operations page genuinely needs to run a handful of system diagnostics (checking uptime, disk capacity, or memory pressure), eliminate the shell interpreter entirely. Map a fixed action key from an allowlist to an exact argument vector and pass `shell=False` so the kernel invokes `execve()` directly on the target binary:

```python
import subprocess
from flask import Flask, abort, jsonify, request

app = Flask(__name__)

# Strict allowlist: user never supplies raw commands, flags, or arbitrary paths
ALLOWED_CHECKS: dict[str, list[str]] = {
    "uptime": ["/usr/bin/uptime", "-p"],
    "disk": ["/bin/df", "-h", "/var/www"],
    "memory": ["/usr/bin/free", "-m"],
}

@app.post("/api/diagnostics")
def run_diagnostic():
    action = (request.get_json(silent=True) or {}).get("action", "")
    argv = ALLOWED_CHECKS.get(action)
    if argv is None:
        abort(400, description="Unsupported diagnostic action")

    result = subprocess.run(
        argv,
        shell=False,
        capture_output=True,
        text=True,
        timeout=5,
        check=False,
    )
    return jsonify({"exit_code": result.returncode, "output": result.stdout})
```

In PHP 7.4+, the equivalent pattern uses `proc_open(["/usr/bin/uptime", "-p"], ...)`—passing an **array** instead of a string bypasses `/bin/sh -c` and executes the binary directly. Neither `;`, `|`, nor `$(...)` has any special meaning when no shell process sits between your application and `execve()`, because the kernel passes each array element verbatim into `argv[]` of the target executable without performing word splitting, glob expansion, or environment variable substitution.

One subtle edge case remains even with `shell=False`: **argument injection**. If your application ever appends a user-controlled filename after a flag (for example, `["/usr/bin/grep", pattern, user_file]`), an input starting with `-` can still be interpreted as a command-line option by the target binary unless you insert the POSIX end-of-options marker (`--`) beforehand or restrict inputs to static dictionary keys like `ALLOWED_CHECKS` above.

---

## Service-Account Containment & Production Guardrails

Pickle Rick finishes with a second classic failure: once code runs inside Apache, `sudo -l` shows that `www-data` holds `(ALL) NOPASSWD: ALL` in `/etc/sudoers`. A single web panel bug therefore escalates straight to `root` without exploiting any kernel flaw, bypassing any filesystem boundaries meant to isolate the web user.

In production, treat web workers as untrusted sandboxes and verify containment regularly:

```bash
# 1. Confirm the web service account has zero sudo privileges
sudo -l -U www-data
# Expected output on a hardened host:
# User www-data is not allowed to run sudo on this host.

# 2. Audit build output for leftover HTML comments and exposed debug files
grep -rn "<!--" /var/www/html/
find /var/www/html/ -type f \( -name "*.bak" -o -name "*.swp" -o -name "*debug*" \)
```

- **Strip privileges from `www-data`:** Remove any `sudoers` entries for web daemons and set `NoNewPrivileges=true`, `ProtectSystem=strict`, and `PrivateTmp=true` in the systemd unit file.
- **Keep non-public files outside `DocumentRoot`:** Store credentials, config templates, and admin diagnostics outside `/var/www/html`, and block `.git`, `.env`, and backup extensions at the reverse proxy.
- **Detect shell spawning in production:** Alert in EDR/auditd whenever `apache2`, `httpd`, `php-fpm`, or `nginx` spawns `/bin/sh`, `/bin/bash`, `curl`, or `python3`—a healthy web worker rarely needs an interactive shell child process.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/binary/sui.gif)
