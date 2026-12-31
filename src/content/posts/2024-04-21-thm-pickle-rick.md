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
readingTime: 4
---

Halloo, **SuiiKawaii** dessu!! ✨ **TryHackMe — Pickle Rick** looks like a silly Rick-and-Morty themed box on the surface, yet underneath it packs a textbook chain of web security mistakes: leftover source comments, `robots.txt` secrets, a broken command denylist, and an overly permissive `sudo` rule. Let's walk through the lab cleanly and extract every defensive lesson from it!

![Suisei Cheer](/assets/images/picoctf/suisei-9.gif)

## Challenge Context

The scenario drops us onto an Apache web server running PHP where Rick needs three hidden ingredients to turn himself back from a pickle. No exotic zero-days or kernel exploits exist here—just everyday misconfigurations that still appear in real-world internal tools and legacy PHP dashboards.

Understanding how four "minor" issues combine into complete root access is the real takeaway of this room.

## Initial Recon & Surface Enumeration

Starting from the web root (`/`), standard browser inspection (`View Page Source`) and light directory discovery immediately surface the authentication puzzle pieces:

```bash
# Inspect HTML source comments and robots.txt on the lab target
curl -s http://<TARGET_IP>/ | grep -i -C 2 "username"
# <!-- Note to self, remember username!
#      Username: R1ckRul3s -->

curl -s http://<TARGET_IP>/robots.txt
# Wubbalubbadubdub

# Probe common PHP paths and static directories
gobuster dir -u http://<TARGET_IP>/ -w /usr/share/wordlists/dirb/common.txt -x php,txt -q
# /assets               (Status: 301)
# /index.html           (Status: 200)
# /login.php            (Status: 200)
# /portal.php           (Status: 302) -> Redirects to /login.php
# /robots.txt           (Status: 200)
```

Notice two subtle traps here:

1. **HTML comments travel to every client.** Stripping secrets from rendered DOM text is not enough; comments in server templates (`index.html` or `.php` views) are sent verbatim over the wire.
2. **`robots.txt` is a public crawler hint, not an access control.** Putting a password, internal path, or API key inside `robots.txt` guarantees automated scanners will read it first.

Authenticating at `/login.php` with `R1ckRul3s` and `Wubbalubbadubdub` issues a session cookie and redirects to `/portal.php`, which exposes a "Command Panel" form.

## Why the Command Denylist Fails

Submitting simple shell checks like `ls -la` inside `/portal.php` returns the directory listing, revealing a file for the first ingredient along with `clue.txt`. Attempting to read `clue.txt` with `cat` triggers a mocked error message (`"Command disabled to make it hard for future PICKLEEEE RICCCCK"`).

The backend implements a classic **keyword denylist**—blocking a handful of commands such as `cat`, `more`, `less`, `head`, and `tail` before passing the input string straight to a shell interpreter:

```php
<?php
// Vulnerable pattern: string blocklist + shell execution
$cmd = $_POST['command'] ?? '';
$blocked = ['cat', 'more', 'less', 'head', 'tail'];

foreach ($blocked as $word) {
    if (stripos($cmd, $word) !== false) {
        die('Command disabled!');
    }
}

// Passing raw user strings to /bin/sh -c invites trivial bypasses
echo '<pre>' . htmlspecialchars(shell_exec($cmd), ENT_QUOTES, 'UTF-8') . '</pre>';
```

Denylists fail because POSIX userlands offer dozens of ways to read files without naming `cat`:

- **Alternative line/file readers:** `nl`, `tac`, `strings`, `sort`, `grep .`, `awk '{print}'`, or `base64`
- **Shell built-ins & I/O redirection:** `while read line; do echo "$line"; done < clue.txt` or `$(<clue.txt)`
- **String evasion:** `c''at clue.txt` or `/bin/c?t clue.txt` defeats naive substring checks like `stripos` because the shell strips quotes and expands globs *after* PHP's check runs.

In the lab, running `nl Sup3rS3cretPickl3Ingred.txt` or `strings` cleanly prints the first ingredient, while `clue.txt` hints to check the host filesystem for the remaining two.

## Privilege Boundary: `www-data` and `sudo`

Enumerating `/home/` turns up a user directory containing the second ingredient (`second ingredients`), readable directly by `www-data`. The third ingredient sits inside `/root/3rd.txt`, which normally requires root privileges.

Checking the web service user's identity and `sudo` policy inside the panel reveals the final misconfiguration:

```bash
id
# uid=33(www-data) gid=33(www-data) groups=33(www-data)

sudo -l
# User www-data may run the following commands on ip-10-10-xx-xx:
#     (ALL) NOPASSWD: ALL
```

Granting `NOPASSWD: ALL` to `www-data` collapses the boundary between the internet-facing web process and full root administration. From that point, `sudo nl /root/3rd.txt` reads the final file without ever prompting for a password.

## Hardening & Key Takeaways

Fixing a server like this requires addressing the root architecture rather than adding more words to `$blocked`:

1. **Eliminate arbitrary shell invocation:** If an admin dashboard genuinely needs diagnostics (like disk usage or service status), map fixed action IDs to hardcoded non-shell invocations (`proc_open` with `bypass_shell => true` or native PHP functions like `disk_free_space()`), and disable dangerous functions globally in `php.ini`.
2. **Isolate the web service account:** `www-data` should never appear in `/etc/sudoers` with `NOPASSWD: ALL`. Enforce systemd sandboxing around Apache or PHP-FPM so even a compromised worker cannot escalate.
3. **Automate secret and comment linting:** Run pre-commit or CI checks to fail builds containing credential comments or stray debug pages before deployment.

```ini
; /etc/php/8.2/fpm/conf.d/99-hardening.ini
; Disable shell-spawning primitives when the application has no CLI dependency
disable_functions = exec,passthru,shell_exec,system,proc_open,popen,pcntl_exec
expose_php = Off
```

Small hygiene gaps rarely stay isolated—HTML comments, weak credential storage, denylist validation, and unrestricted `sudo` form a straight line from recon to `root`.

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
