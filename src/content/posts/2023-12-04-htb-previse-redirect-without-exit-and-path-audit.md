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
readingTime: 5
---

Browsers are notoriously good at hiding server-side authentication bugs. If a PHP script sets `header('Location: login.php')` without calling `exit;`, a browser immediately follows the `302 Found` redirect and discards the response body—making everything look secure during manual click-testing. Meanwhile, `curl` or any raw HTTP client sees the full HTML page and can still drive `POST` handlers straight through the unauthenticated route. **HTB — Previse** pairs that exact redirect trap with a classic `sudo` `PATH` hijacking bug.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## Why Browsers Hide Missing `exit()` Calls After PHP Redirects

Inside PHP's SAPI lifecycle, `header('Location: ...')` is **not** control flow—it simply pushes a header entry onto the outgoing response header list. The Zend VM keeps evaluating every statement below that `if` block until the script reaches end-of-file, hits `exit`/`die`, or aborts with a fatal error:

```text
Unauthenticated POST /accounts.php
        │
        ├─▶ header('Location: login.php') queues HTTP 302
        ├─▶ (no exit;) PHP keeps running!
        ├─▶ INSERT INTO accounts (...) executes in MySQL
        └─▶ Protected HTML form rendered in 302 body
```

Two subtle runtime details make this bug unusually deceptive during development and QA:
- **State mutations still commit:** Any `POST` handler sitting below the redirect guard executes normally for unauthenticated callers—allowing them to insert new users in `accounts.php` or retrieve zipped source archives from `download.php` even though the HTTP status line reads `302 Found`.
- **Output buffering and `headers_sent()` traps:** If stray whitespace or HTML is emitted before `header()`, PHP logs a warning and drops the `Location` header altogether unless output buffering (`ob_start()`) hides the symptom—while still running the protected body whenever `exit;` is omitted.
- **Client vs. server enforcement mismatch:** Treating a redirect as access control shifts enforcement onto the HTTP client's willingness to obey `Location`, which breaks immediately under `curl`, intercepting proxies, or scripted `POST` requests.

---

## Closing Both the Redirect Bypass and Downstream `exec()` Sink

Replace scattered `header('Location: ...')` calls with a single fail-closed authentication helper that unconditionally terminates execution, and remove shell commands from log-formatting endpoints:

```php
<?php
// VULNERABLE: PHP continues executing after setting the Location header
session_start();
if (!isset($_SESSION['user'])) {
    header('Location: login.php');
    // Missing exit; here! Everything below still runs for unauthenticated clients.
}

// SAFE: Centralized auth guard that unconditionally halts execution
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

In Previse, getting past the redirect exposes a second sink in `logs.php`: user-supplied `$_POST['delim']` is concatenated straight into `exec("python /opt/scripts/log_process.py " . $_POST['delim'])`. Reaching for `escapeshellarg()` or `escapeshellcmd()` often creates a false sense of security here—mixing the two can re-introduce argument splitting, and even properly quoted arguments still allow option injection if the Python script accepts `--flags`. Either map the input through an explicit dictionary allowlist or parse the log natively in PHP with zero subprocesses:

```php
<?php
// Allowlist delimiter mapping + native PHP parsing (zero exec() / shell_exec())
$allowedDelimiters = [
    'comma' => ',',
    'tab'   => "\t",
    'space' => ' ',
];

$delimKey = $_POST['delim'] ?? '';
if (!isset($allowedDelimiters[$delimKey])) {
    http_response_code(400);
    exit('Invalid delimiter');
}

$delimiter = $allowedDelimiters[$delimKey];
$file = new SplFileObject('/var/log/app/access.log', 'r');
while (!$file->eof()) {
    $fields = $file->fgetcsv($delimiter);
    // Render escaped fields safely with htmlspecialchars(..., ENT_QUOTES, 'UTF-8')
}
```

---

## Proving the Fix with Raw HTTP Inspection

Never verify authentication redirects in a desktop browser or with `curl -L`, because both automatically follow `302` headers and hide what came back in the initial response. Always inspect raw responses without following redirects so any leaked HTML or non-zero body size fails visibly:

```bash
# Inspect status, headers, and body without following HTTP 302 redirects
curl -i -s http://127.0.0.1:8080/accounts.php
```

```http
# Before patch: 302 Found STILL leaks the protected HTML form body!
HTTP/1.1 302 Found
Location: login.php
Content-Type: text/html; charset=UTF-8

<!DOCTYPE html>
<html>
  <body><h2>Create New Account</h2><form method="POST">...</form></body>
</html>

# After patch: 302 Found halts immediately with zero body leakage
HTTP/1.1 302 Found
Location: /login.php
Content-Length: 0
```

Adding an automated `curl` check (asserting `%{size_download} == 0` and HTTP `302` for every protected route without cookies) in CI catches missing `exit;` regressions before deployment. Rather than duplicating auth checks across dozens of files, enforce authentication in a front controller or shared bootstrap included before any route handler renders output. At the same time, mark session cookies `HttpOnly`, `SameSite=Lax`, and `Secure` over TLS, and regenerate the session ID on login (`session_regenerate_id(true)`) so valid session identifiers cannot be read by script, fixed across logins, or leaked over plaintext HTTP.

---

## Eliminating `PATH` Hijacking in Sudo-Permitted Scripts

Once a foothold exists on the host, Previse transitions to a `sudo` rule permitting a backup shell script (`/opt/scripts/access_backup.sh`). When a root-executed script invokes `gzip`, `date`, or `tar` by bare command name—and `sudoers` lacks `Defaults secure_path`, preserves `PATH` via `env_keep`, or grants `SETENV`—a local user can prepend `/tmp` to `PATH`, drop an executable named `gzip`, and execute arbitrary code as `root`. Even when `secure_path` is enabled in `/etc/sudoers`, scripts invoked by cron, custom C wrappers, or misconfigured `sudoers.d` drop-ins can still inherit a caller-controlled environment.

Always treat the caller's environment as untrusted inside privileged scripts: reset `PATH` explicitly at the top, call every binary by its canonical path, pass `--` before file arguments so filenames starting with `-` cannot inject tar or gzip flags, and lock down output permissions:

```bash
#!/usr/bin/env bash
set -euo pipefail

# Pin a minimal root-owned PATH regardless of caller sudoers settings
PATH="/usr/sbin:/usr/bin:/sbin:/bin"
export PATH

BACKUP_SRC="/var/log/apache2/access.log"
BACKUP_DST="/var/backups/access-$(/usr/bin/date -u +%Y%m%dT%H%M%SZ).log.gz"

# Call binaries by absolute path, terminate options with --, and restrict output mode
/usr/bin/gzip -c -- "$BACKUP_SRC" > "$BACKUP_DST"
/bin/chmod 0600 "$BACKUP_DST"
```

Verify that both the script and every parent directory (`/opt`, `/opt/scripts`) are owned by `root:root` with no group or world write permissions (`chmod 0750 /opt/scripts/access_backup.sh`), otherwise an unprivileged user could rename or replace the script itself. Where a `sudo` rule only needs file archiving, consider replacing a custom wrapper script entirely with targeted filesystem ACLs or a narrow `systemd` timer that runs without interactive user invocation.

---

## Static Checks & Sudoers Policy Verification

Catch both classes of defects continuously across your build and host-auditing pipelines rather than relying on manual code review:

- **Audit `sudoers` policy defaults:** Run `sudo -l` across service accounts during host hardening to confirm no rule includes `SETENV`, `NOPASSWD` wrappers with wildcards, or missing `secure_path`, and validate syntax before reloading:

```bash
sudo visudo -c
sudo grep -E 'env_reset|secure_path|SETENV|env_keep' /etc/sudoers /etc/sudoers.d/* 2>/dev/null
```

- **Lint PHP redirects and sinks in CI:** Add a Semgrep or PHPStan custom rule flagging any `header('Location: ...')` call not immediately followed by `exit` or `die`, ban `exec`/`shell_exec`/`passthru` on superglobals (`$_GET`, `$_POST`, `$_REQUEST`), and enable `auditd` `execve` logging to alert whenever `www-data` or `apache` spawns unexpected interpreters or shells.
- **Keep backup archives out of the webroot:** Never expose `download.php` endpoints that stream raw site archives or `mysqldump` snapshots unless gated by strict role-based authorization and isolated out-of-band storage.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
