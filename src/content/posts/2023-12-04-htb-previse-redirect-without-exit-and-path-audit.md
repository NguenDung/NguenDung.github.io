---
title: "HTB — Previse: Calling exit() After PHP Redirects & Absolute Sudo Paths"
description: "Terminating execution immediately after HTTP 302 auth redirects in PHP — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-01-14"
slug: "htb-previse-redirect-without-exit-and-path-audit"
category: "Web"
series: "hackthebox"
seriesOrder: 29
difficulty: "Beginner"
tags: ["hackthebox", "web", "php", "priv-esc"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 4
---

Konmachi~! **SuiiKawaii** here! 💙✨ **HTB — Previse** demonstrates two deceptively tiny mistakes that cause massive security failures: forgetting to call `exit;` after a PHP `header("Location: ...")` redirect, and invoking unqualified command names inside a `sudo`-permitted shell script. Let's inspect both bugs and verify the fixes cleanly.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## Trust Boundary Failure: Redirects Are Not Execution Halts

Many developers assume that sending an HTTP `302 Found` redirect via `header("Location: login.php")` stops the current PHP script from running. It does **not**. `header()` only queues an HTTP response header; PHP happily continues executing every line below it, rendering protected HTML and even processing `POST` state changes!

A regular browser hides this bug because it immediately follows the `Location` header to `login.php` and discards the `302` response body. Any HTTP client that inspects the raw response without auto-following redirects—such as `curl`, an intercepting proxy, or an automated test—receives the full protected page and can even submit unauthenticated `POST` requests to create accounts or trigger backend logic.

---

## Anatomy of a Missing `exit()` After `header("Location: ...")`

Compare the vulnerable PHP guard pattern with a centralized, fail-closed authentication helper:

```php
<?php
// VULNERABLE: PHP continues executing after setting the Location header
session_start();
if (!isset($_SESSION['user'])) {
    header('Location: login.php');
    // Missing exit; here! Everything below still runs for unauthenticated clients.
}

// SAFE: Dedicated auth guard that unconditionally terminates execution
function require_authenticated_session(): void {
    if (session_status() !== PHP_SESSION_ACTIVE) {
        session_start();
    }
    if (empty($_SESSION['user'])) {
        http_response_code(302);
        header('Location: /login.php');
        exit;
    }
}

require_authenticated_session();
```

Notice the second subtle trap in Previse: once authenticated, `logs.php` passed a user-supplied `delim` parameter straight into `exec("python /opt/scripts/log_process.py " . $_POST['delim'])`. Never concatenate `$_POST` fields into `exec()` or `shell_exec()`. Validate against a strict allowlist (e.g., `in_array($delim, ['comma', 'tab', 'space'], true)`) or better yet, process the file directly in PHP using `fgetcsv()` / `SplFileObject` with zero shell invocation.

---

## Verifying the Redirect Fix with `curl`

You can test whether any PHP route leaks body content alongside a `302` redirect by calling `curl` **without** `-L` (so redirects are not followed):

```bash
# Inspect raw HTTP status and body without following 302 redirects
curl -i -s http://127.0.0.1:8080/accounts.php
```

```http
# Before patch: 302 Found STILL emits the protected HTML form body!
HTTP/1.1 302 Found
Location: login.php
Content-Type: text/html; charset=UTF-8

<!DOCTYPE html>
<html>
  <body><h2>Create New Account</h2><form method="POST">...</form></body>
</html>

# After patch: 302 Found terminates immediately with zero body leakage
HTTP/1.1 302 Found
Location: /login.php
Content-Length: 0
```

Adding this check as a regression test in CI guarantees that no future route refactor drops `exit;` after an auth redirect. In parallel, keep session cookies marked `HttpOnly`, `SameSite=Lax`, and `Secure` over HTTPS so authenticated session IDs cannot be intercepted or forged across origins.

---

## Auditing Unqualified Commands in Sudo-Permitted Scripts

On the Linux side, Previse also highlights why a `sudo` rule allowing a shell script (`/opt/scripts/access_backup.sh`) becomes dangerous if the script calls commands like `gzip` or `date` without absolute paths—especially when `sudoers` lacks `secure_path` or preserves caller `PATH`. If a user can prepend `/tmp` to `PATH` and drop an executable named `gzip`, the privileged script runs the attacker's binary as `root`.

Harden both the script and the `/etc/sudoers.d/` policy:

```bash
#!/usr/bin/env bash
set -euo pipefail

# Enforce a minimal, root-owned PATH inside every privileged script
PATH="/usr/sbin:/usr/bin:/sbin:/bin"
export PATH

BACKUP_SRC="/var/log/apache2/access.log"
BACKUP_DST="/var/backups/access-$(/usr/bin/date -u +%Y%m%dT%H%M%SZ).log.gz"

# Invoke binaries by absolute path and verify destination permissions
/usr/bin/gzip -c -- "$BACKUP_SRC" > "$BACKUP_DST"
/bin/chmod 0600 "$BACKUP_DST"
```

Then verify your `sudoers` configuration enforces `env_reset` and `secure_path`:

```bash
# Validate sudoers syntax and inspect active Defaults
sudo visudo -c
sudo grep -E 'env_reset|secure_path' /etc/sudoers /etc/sudoers.d/* 2>/dev/null
```

---

## Key Defensive Takeaways

- **Wrap redirects in a mandatory helper:** Never scatter bare `header("Location: ...")` calls across PHP templates; use a single `redirect_and_exit()` or `require_authenticated_session()` function that always calls `exit;`, and enforce it with static analysis (PHPStan/Psalm or Semgrep).
- **Eliminate `exec()` on request inputs:** Replace shell-out log parsers with native language file APIs (`SplFileObject`, `fgetcsv`) so user-controlled delimiters cannot break out into shell commands.
- **Lock down privileged scripts:** Always use absolute paths (`/usr/bin/gzip`), reset `PATH` at the top of root-executed scripts, ensure the script and its parent directory are owned by `root` (`0700`/`0755`), and keep `Defaults env_reset` + `Defaults secure_path` active in `/etc/sudoers`.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
