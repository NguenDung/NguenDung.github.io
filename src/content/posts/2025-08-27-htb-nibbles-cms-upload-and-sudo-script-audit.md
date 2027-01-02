---
title: "Hack The Box — Nibbles: Outdated CMS Hardening & Writable Sudo Scripts"
description: "Preventing authenticated PHP CMS upload RCE and verifying ownership of every script permitted in `sudoers`."
pubDate: "2025-09-22"
slug: "htb-nibbles-cms-upload-and-sudo-script-audit"
category: "Web"
series: "hackthebox"
seriesOrder: 15
difficulty: "Beginner"
tags: ["hackthebox","web","file-upload","php","priv-esc"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 5
---

An HTTP root page returning nothing but `<b>Hello world!</b>` usually looks like an unfinished placeholder. Curl the raw HTML source anyway, and you find `<!-- /nibbleblog/ directory. Nothing interesting here! -->` sitting right below it. That single developer breadcrumb points straight to an unmaintained 2014 flat-file PHP CMS (`Nibbleblog v4.0.3`), where weak login throttling, an unvalidated plugin upload handler, and a user-writable `sudoers` target combine into a complete compromise.

**Hack The Box — Nibbles** is compact enough to analyze end to end, yet every step mirrors bugs still caught in production audits today.

![Suisei Intro](/assets/images/aboutme/suisei.gif)

---

## Footprinting Nibbleblog 4.0.3 & Login Throttling Gaps

Inspecting the raw response from `/` and the exposed `/nibbleblog/README` confirms both the hidden application path and its exact release:

```bash
$ curl -sS http://10.10.10.75/
<b>Hello world!</b>
<!-- /nibbleblog/ directory. Nothing interesting here! -->

$ curl -sS http://10.10.10.75/nibbleblog/README | head -n 5
====== Nibbleblog ======
Version: v4.0.3
Codename: Coffee
Release date: 2014-04-01
```

Because Nibbleblog stores configuration, user records, and posts as flat XML files rather than SQL tables, shipping `README` files and predictable paths (`/nibbleblog/content/private/`) exposes application metadata immediately. Even worse, `admin.php` pairs a guessable password (`nibbles`) with a naive brute-force defense: Nibbleblog's built-in IP blacklist tracks failed attempts in local flat files keyed only by the apparent client IP. In PHP applications that trust `$_SERVER['HTTP_X_FORWARDED_FOR']` or `HTTP_CLIENT_IP` ahead of `REMOTE_ADDR` without validating a trusted reverse proxy hop, an attacker can spoof a fresh forwarding header on every POST request and reset the lockout counter indefinitely—or simply rotate source addresses across NAT pools.

That failure highlights a broader rule for web authentication: never roll custom flat-file IP lockouts inside application PHP. Rate limiting belongs at the reverse proxy (`limit_req_zone` in Nginx) or WAF using the real TCP peer address (or a cryptographically verified proxy protocol header), combined with per-account exponential backoff and MFA.

```text
  HTTP / (HTML comment) ──▶ /nibbleblog/README (v4.0.3 fingerprint)
         │
         ▼  admin.php (weak password + fragile IP blacklist)
  my_image plugin upload (CVE-2015-6967)
         │
         ▼  writes /content/private/plugins/my_image/image.php
  Apache executes PHP [www-data / nibbler]
         │
         ▼  sudo /home/nibbler/personal/stuff/monitor.sh (owned by nibbler)
  root (uid=0)
```

---

## Why `my_image` File Upload Validation Breaks (CVE-2015-6967)

In Nibbleblog 4.0.3, the `my_image` plugin (`admin.php?controller=plugins&action=config&plugin=my_image`) handles uploaded image files by writing them directly to `content/private/plugins/my_image/image.php`—retaining a `.php` extension inside an Apache-served directory without inspecting file magic bytes or disabling script execution in `content/`.

Upload defenses fail in production for three recurring reasons:
1. **Trusting `$_FILES['file']['type']` or file extensions:** The `Content-Type` header on a multipart upload comes straight from the client and can be forged as `image/png` around PHP code.
2. **Naive `getimagesize()` or header checks:** A valid `GIF89a;` header followed by `<?php system($_GET['cmd']); ?>` passes `getimagesize()` as a valid GIF, yet Apache's PHP handler still executes the embedded tag if the filename ends in `.php` (or `.phtml`, `.phar`, or `.php.jpg` under older Apache `AddHandler` multi-extension matching!).
3. **Executable upload folders:** Allowing the PHP interpreter to run inside user-writable directories turns any bypass—even a polyglot image—into immediate code execution.

A durable PHP upload pipeline validates magic bytes via `finfo`, strips the original filename completely, and writes outside executable paths:

```php
<?php
declare(strict_types=1);

function saveSafeImageUpload(array $file, string $uploadDir): string
{
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        throw new RuntimeException('Upload failed.');
    }

    // Inspect magic bytes via libmagic instead of trusting client Content-Type
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->file($file['tmp_name']);
    $allowed = ['image/png' => 'png', 'image/jpeg' => 'jpg', 'image/webp' => 'webp'];

    if (!isset($allowed[$mime])) {
        throw new RuntimeException('Unsupported image MIME type.');
    }

    // Store with an opaque name outside any PHP-executable directory
    $safeName = bin2hex(random_bytes(16)) . '.' . $allowed[$mime];
    $dest = rtrim($uploadDir, '/') . '/' . $safeName;

    if (!move_uploaded_file($file['tmp_name'], $dest)) {
        throw new RuntimeException('Failed to store validated upload.');
    }
    chmod($dest, 0644);
    return $safeName;
}
```

Pair that application check with a web-server rule ensuring `/content/` and `/uploads/` can never invoke PHP, even if an unexpected file lands there:

```nginx
# Nginx: block PHP execution under upload & content paths
location ~* ^/(content|uploads)/.*\.(php|phtml|phar)$ {
    return 403;
}
```

```apache
# Apache: disable mod_php engine inside user-writable directories
<Directory "/var/www/html/nibbleblog/content">
    php_admin_flag engine off
</Directory>
```

---

## Auditing `sudoers` Targets & Ancestor Directory Chains

Once a shell lands as `nibbler`, `sudo -l` surfaces a textbook privilege-escalation anti-pattern:

```bash
$ sudo -l
User nibbler may run the following commands on Nibbles:
    (root) NOPASSWD: /home/nibbler/personal/stuff/monitor.sh

$ stat -c "%U:%G %a %n" /home/nibbler/personal/stuff/monitor.sh
nibbler:nibbler 777 /home/nibbler/personal/stuff/monitor.sh
```

Giving `root` `NOPASSWD` permission to run a script inside `/home/nibbler/` fails on multiple fronts:
- **Direct file write (`0777`, `nibbler:nibbler`):** The user can append or overwrite commands directly.
- **Writable ancestor directories:** Even if `monitor.sh` were `root:root` `0755`, because `/home/nibbler/personal/stuff/` belongs to `nibbler`, the user can `mv` the script aside and drop a new file with the same name.
- **Shell script hygiene (`PATH` & unquoted variables):** If a privileged `.sh` script calls `df`, `awk`, or `curl` without absolute paths—or sources config files writable by non-root users—attackers can hijack execution even when the script itself is immutable.

Always audit the entire directory chain with `namei -l` before approving any `sudoers` rule, and relocate maintenance scripts into root-owned system paths:

```bash
# Move privileged script out of user home and enforce strict permissions
sudo install -o root -g root -m 0750 /home/nibbler/personal/stuff/monitor.sh /usr/local/sbin/monitor.sh

# Verify EVERY ancestor component from / downward is root-owned and non-writable
namei -l /usr/local/sbin/monitor.sh
```

In `/etc/sudoers.d/monitoring`, reference `/usr/local/sbin/monitor.sh` explicitly, verify `Defaults env_reset` and `Defaults secure_path` are active, and add `NOEXEC` if the script does not need to spawn child binaries. Inside the script itself, avoid bare relative commands (`df`, `awk`), quote every variable expansion (`"$var"`), and never `source` files from user-owned directories. Even better, ask whether `sudo` is needed at all: for host telemetry scripts, running a read-only `systemd` timer as a dedicated unprivileged monitoring user (with `SupplementaryGroups` only for the logs it needs) or exporting metrics via a Prometheus textfile collector removes the `root` escalation path altogether.

Also monitor upload directories and `sudo` usage proactively with `auditd` (`-w /var/www/html/nibbleblog/content -p wa` and `-w /usr/local/sbin/monitor.sh -p wa`) so unexpected file drops or script edits generate immediate alerts.

---

## Hardening & Audit Checklist

- **Retire dead CMS codebases:** Nibbleblog has been unmaintained for over a decade; migrate off legacy flat-file PHP apps and strip `README`/changelog files from public webroots.
- **Protect `/admin.php`:** Enforce strong passphrases, MFA or VPN/IP allowlisting, and reverse-proxy rate limiting rather than in-app IP flat files.
- **Enforce non-executable upload storage:** Validate magic bytes with `finfo`, randomize filenames, and disable PHP execution across upload directories.
- **Lock down `sudoers` paths end to end:** Check `namei -l` on every `sudo`-permitted binary or script so neither the file nor any parent folder is writable by non-root users.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/behemoth/sui.gif)
