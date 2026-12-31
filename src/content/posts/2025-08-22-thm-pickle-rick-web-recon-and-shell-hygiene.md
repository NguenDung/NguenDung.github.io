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
readingTime: 4
---

Hello there — **SuiiKawaii** here! 👋✨ **TryHackMe — Pickle Rick** looks lighthearted on the surface, yet it captures two mistakes that still show up in real-world web engagements: leaving developer notes inside HTML source and trying to secure a shell command panel with a naive word blocklist. Let's inspect how those boundaries fail and how to engineer them properly.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Lab Scenario & Initial Recon Trail

In Pickle Rick, the landing page shows nothing suspicious in the rendered browser view. Yet checking the raw HTTP response body and common discovery files immediately uncovers leftovers from development—a hardcoded username inside an HTML comment, a clue in `robots.txt`, and unlinked PHP endpoints (`login.php`, `portal.php`) exposed directly in the Apache webroot:

```bash
$ curl -sS http://10.10.x.x/ | grep -n "<!--" -A 3
18:  <!--
19:    Note to self, remember username!
20:    Username: R1ckRul3s
21:  -->

$ curl -sS http://10.10.x.x/robots.txt
Wubbalubbadubdub
```

This isn't brute-force hacking—it is basic HTTP inspection. Anything served inside `/var/www/html` without access controls is public to the world, whether or not a navigation bar links to it.

---

## Anatomy of Webroot Information Leakage

Developers frequently treat HTML comments, staging `.php` scripts, and `robots.txt` entries as "hidden" because casual visitors don't see them in a browser. That assumption breaks down immediately:

- **HTML/JS comments** survive into production templates and routinely expose usernames, internal hostnames, or test routes.
- **`robots.txt`** is an advisory file for search crawlers, not an access-control mechanism; listing `/admin-debug` or `/backup` there advertises sensitive endpoints.
- **Unauthenticated or debug panels** like `portal.php` often sit side-by-side with static assets in the same directory without centralized auth middleware.

---

## Why Command Blocklists Always Collapse

Once authenticated to `portal.php`, the application exposes a "Command Panel" that accepts a string and runs it via PHP's shell execution layer after checking a short list of forbidden commands (`cat`, `more`, `head`, `tail`, `nano`). Here is why that pattern is fundamentally unfixable:

```php
<?php
// Anti-pattern: trying to sanitize shell input with a keyword blocklist
$blocked = ["cat", "head", "tail", "more", "less", "vi", "nano"];
$cmd = $_POST["command"] ?? "";

foreach ($blocked as $word) {
    if (stripos($cmd, $word) !== false) {
        die("Command disabled to make it safe!");
    }
}
// Still passes input straight to /bin/sh -c!
echo "<pre>" . htmlspecialchars(shell_exec($cmd)) . "</pre>";
```

A shell interpreter (`/bin/sh`) offers dozens of ways to read files or chain commands without ever typing `cat`: utilities like `strings`, `grep`, `nl`, `awk`, `tac`, or pure shell redirection (`$(<file)`), as well as command separators (`;`, `&&`, `|`) and quoting tricks (`c''at`). You cannot secure `/bin/sh -c` by banning a handful of English words.

---

## Replacing Shell Interpolation with Safe Subprocess Calls

If an admin diagnostic tool legitimately needs to run a handful of fixed system checks (such as `uptime` or checking disk usage), **never invoke a shell**. Map user-selected action names to fixed argument arrays executed directly via `execve`:

```python
import subprocess
from flask import Flask, abort, jsonify, request

app = Flask(__name__)

# Strict allowlist: user never supplies raw commands or arbitrary paths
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

With `shell=False` and a static `ALLOWED_CHECKS` dictionary, shell metacharacters, command chaining, and alternative binaries are impossible to trigger.

---

## Web Service Containment & Hardening

Finally, Pickle Rick illustrates why service-account containment matters: on the lab host, `www-data` holds `(ALL) NOPASSWD: ALL` in `/etc/sudoers`, turning web command execution directly into `root`.

```bash
# Audit web service user privileges and remove unexpected sudo grants
sudo -l -U www-data
# Expected output for a hardened web tier:
# User www-data is not allowed to run sudo on this host.

# Strip HTML comments during build/CI and block backup/temp files in Nginx
grep -rn "<!--" /var/www/html/
```

- **Never put `www-data` in `sudoers`:** Web workers should run unprivileged, with `NoNewPrivileges=true` in systemd.
- **Scrub templates before deploy:** Strip HTML comments and remove `portal.php` / debug pages from production builds.
- **Ban shell-based `exec()`/`shell_exec()`:** Replace arbitrary command panels with typed API endpoints using fixed argument vectors.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
