---
title: "TryHackMe — Pickle Rick"
description: "Step-by-step web reconnaissance notes for TryHackMe Pickle Rick: HTML comments, robots.txt discovery, command-filter design flaws, and least-privilege web users."
pubDate: "2024-06-13"
slug: "thm-pickle-rick"
category: "Web"
series: "tryhackme"
seriesOrder: 5
difficulty: "Beginner"
tags: ["tryhackme", "web", "recon", "command-injection", "linux"]
officialUrl: "https://tryhackme.com/room/picklerick"
comments: true
readingTime: 5
---

Cartoony theming makes **TryHackMe — Pickle Rick** look lighthearted, yet its actual attack path mirrors a surprisingly common production post-mortem: leftover template comments leaking credentials, a secret tucked into `robots.txt`, a regex-style shell command blocklist, and `www-data` granted passwordless `sudo`. None of those four flaws require kernel exploits or clever memory corruption—they simply reinforce one another until an unauthenticated visitor holds `root`.

![Suisei Cheer](/assets/images/homelab/Suiw.gif)

```text
Public HTTP              Auth Boundary          OS Shell Boundary        Root Boundary
┌──────────────────┐     ┌──────────────┐       ┌──────────────────┐     ┌─────────────────────┐
│ HTML comment +   │ ──► │ /login.php   │ ────► │ /portal.php      │ ──► │ sudo -l             │
│ robots.txt creds │     │ session cookie       │ stripos() filter │     │ (ALL) NOPASSWD: ALL │
└──────────────────┘     └──────────────┘       └──────────────────┘     └─────────────────────┘
```

## Unauthenticated Recon: What Crosses the Wire

Inspecting the raw HTTP response from `/` alongside `robots.txt` and common PHP routes surfaces the login material immediately:

```bash
# Inspect HTML source comments and robots.txt on the lab target
curl -s http://<TARGET_IP>/ | grep -i -C 2 "username"
# <!-- Note to self, remember username!
#      Username: R1ckRul3s -->

curl -s http://<TARGET_IP>/robots.txt
# Wubbalubbadubdub

# Enumerate PHP endpoints and static assets
gobuster dir -u http://<TARGET_IP>/ -w /usr/share/wordlists/dirb/common.txt -x php,txt -q
# /assets               (Status: 301)
# /index.html           (Status: 200)
# /login.php            (Status: 200)
# /portal.php           (Status: 302) -> Redirects to /login.php
# /robots.txt           (Status: 200)
```

Two common misunderstandings show up right here:

1. **HTML comments vs. server-side comments:** Developers occasionally leave reminder notes in `.html` or `.php` view templates thinking "it's commented out." Unlike `<?php /* ... */ ?>`, which stays inside the PHP bytecode on disk, `<!-- ... -->` travels verbatim in the HTTP body to every browser, curl probe, and search crawler—and once indexed or committed to git history, rotating the secret is mandatory.
2. **`robots.txt` is an indexing hint, not an ACL:** Automated scanners fetch `/robots.txt` on their very first pass; placing internal admin paths, tokens, or passwords inside it turns a crawler file into a recon shortcut. Meanwhile, watching `gobuster -x php,txt` return `302` on `/portal.php` tells you an authenticated backend route exists and is worth revisiting the moment you obtain credentials.

Logging into `/login.php` with `R1ckRul3s` and `Wubbalubbadubdub` sets a PHP session cookie (`PHPSESSID`) and opens `/portal.php`, which exposes a web "Command Panel." Notice also why authentication guards on pages like `/portal.php` must execute and call `exit()` *before* any HTML or form-handling logic runs: if a `header("Location: /login.php")` redirect is sent without halting execution, an attacker sending a direct `POST` request via `curl` can still trigger backend actions behind the redirect. In production, pair that early `exit()` with `session_regenerate_id(true)` on login plus `HttpOnly` and `SameSite=Lax` cookie attributes.

## Why Shell Keyword Denylists Always Lose

Running `ls -la` inside `/portal.php` lists the webroot, revealing the first ingredient file alongside `clue.txt`. Trying `cat clue.txt`, however, triggers a warning (`"Command disabled to make it hard for future PICKLEEEE RICCCCK"`).

Under the hood, the backend validates input with a short substring denylist before handing the raw command string to `/bin/sh -c` via `shell_exec()`:

```php
<?php
// Vulnerable pattern: case-insensitive substring blocklist + shell_exec
$cmd = $_POST['command'] ?? '';
$blocked = ['cat', 'more', 'less', 'head', 'tail'];

foreach ($blocked as $word) {
    if (stripos($cmd, $word) !== false) {
        die('Command disabled!');
    }
}

echo '<pre>' . htmlspecialchars(shell_exec($cmd), ENT_QUOTES, 'UTF-8') . '</pre>';
```

Filtering shell commands by banned words fails on two independent levels:

- **POSIX userland breadth:** Blocking five pagers leaves dozens of standard utilities untouched (`nl`, `tac`, `strings`, `sort`, `grep .`, `awk '{print}'`, `base64`), as well as pure shell built-ins (`while IFS= read -r line; do printf '%s\n' "$line"; done < clue.txt` or `$(<clue.txt)`).
- **Parse-order mismatch:** Internally, PHP's `shell_exec()` calls `popen()`, which spawns `/bin/sh -c` with the entire raw string. Because PHP runs `stripos()` *before* `/bin/sh` performs quote removal, backslash unescaping, `$IFS` field splitting, and pathname globbing, strings such as `c''at clue.txt`, `c\at clue.txt`, or `/bin/c?t clue.txt` never match `"cat"` yet still resolve cleanly to `/bin/cat` at execution time.

In the lab, `nl Sup3rS3cretPickl3Ingred.txt` or `strings` displays the first ingredient cleanly, while `clue.txt` directs us to check the wider host filesystem.

## Collapsing Privilege Boundaries with `sudoers`

Browsing `/home/` locates the second ingredient (`second ingredients`), already readable by `www-data`. The third sits inside `/root/3rd.txt`. Checking the current user and `sudo` policy explains why `www-data` can reach it:

```bash
id
# uid=33(www-data) gid=33(www-data) groups=33(www-data)

sudo -l
# User www-data may run the following commands on ip-10-10-xx-xx:
#     (ALL) NOPASSWD: ALL
```

`sudo` is a root-owned SUID broker designed to enforce fine-grained delegation via `/etc/sudoers`—normally resetting environment variables (`env_reset`), locking `PATH` (`secure_path`), and prompting for a password. Granting `(ALL) NOPASSWD: ALL` to an internet-facing web worker completely erases the isolation between Apache and `root`, allowing `sudo nl /root/3rd.txt` to succeed without a password prompt and hiding subsequent commands behind a privileged shell. Even narrower `sudoers` entries become risky if they allow wildcards (`*` traversing directories), interactive pagers or editors (`less`, `vi`), or interpreters (`python`, `find`), any of which can break out to a root shell unless constrained with `NOEXEC` and exact argument matching.

## Hardening Web Workers and Detecting Abuse

Securing a host like this means removing the execution primitive and isolating the worker rather than expanding `$blocked`:

1. **Remove shell invocation:** Replace `shell_exec()` with native language APIs (`disk_free_space()`, `scandir()`) or fixed action IDs mapped to `proc_open(..., ['bypass_shell' => true])` with hardcoded argument arrays, and disable dangerous functions globally in `php.ini`.
2. **Sandbox the web service:** Remove `www-data` from `/etc/sudoers`, and run PHP-FPM/Apache under a systemd unit with `NoNewPrivileges=yes`, `ProtectSystem=strict`, and `PrivateTmp=yes`. At the kernel level, `NoNewPrivileges=yes` sets `PR_SET_NO_NEW_PRIVS` on the worker process so `execve()` refuses to honor SUID bits on `sudo` or any other binary—blocking elevation even if a misconfiguration slips in.
3. **Detect and prevent earlier:** Add CI secret/comment scanning (`gitleaks`, pre-commit hooks) to catch hardcoded credentials in templates, and monitor `auditd` `execve` logs for web worker UIDs (`uid=33`) spawning shells (`/bin/sh`, `/bin/bash`) or invoking `sudo`.

```ini
; /etc/php/8.2/fpm/conf.d/99-hardening.ini
disable_functions = exec,passthru,shell_exec,system,proc_open,popen,pcntl_exec
expose_php = Off
```

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/wink.gif)
