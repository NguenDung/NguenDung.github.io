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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ **Hack The Box — Nibbles** is one of the cleanest beginner labs for understanding how minor oversights stack into a full compromise. An HTML comment leaks a hidden blog path, a legacy PHP CMS trusts an uploaded file's extension without server-side validation, and a `sudoers` entry executes a user-owned shell script as `root`.

![Suisei Intro](/assets/images/aboutme/suisei.gif)

---

## Target Footprint: Nibbleblog 4.0.3

On initial HTTP inspection, the root page looks like a plain "Hello world!" placeholder—until you check the raw HTML source and spot a comment pointing directly to `/nibbleblog/`:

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

Leaving `README` files and directory comments intact hands any visitor exact product and version fingerprints (`Nibbleblog v4.0.3`). Combined with a weak default-style password (`nibbles`) and missing brute-force throttling on `admin.php`—whose legacy IP blacklist only locks out a single source address after repeated failures and is trivial to evade via rotation or `X-Forwarded-For` trust bugs—an attacker reaches the plugin administration panel without triggering alerts.

---

## Tracing the Authenticated Plugin Upload Flaw

Nibbleblog 4.0.3's `my_image` plugin (**CVE-2015-6967**) accepts an image upload via `admin.php?controller=plugins&action=config&plugin=my_image`. Because the plugin writes the uploaded payload directly into `content/private/plugins/my_image/image.php` (preserving executable PHP handling inside an Apache-served directory) without validating true MIME types or blocking PHP execution, any uploaded `.php` script executes with `www-data` privileges.

To eliminate this class of vulnerability in PHP upload pipelines, combine three controls: magic-byte MIME verification, randomized non-executable filenames, and storing uploads outside PHP-executable paths:

```php
<?php
declare(strict_types=1);

function saveSafeImageUpload(array $file, string $uploadDir): string
{
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        throw new RuntimeException('Upload failed.');
    }

    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->file($file['tmp_name']);
    $allowed = ['image/png' => 'png', 'image/jpeg' => 'jpg', 'image/webp' => 'webp'];

    if (!isset($allowed[$mime])) {
        throw new RuntimeException('Unsupported image MIME type.');
    }

    // Generate an opaque filename and store outside executable webroot
    $safeName = bin2hex(random_bytes(16)) . '.' . $allowed[$mime];
    $dest = rtrim($uploadDir, '/') . '/' . $safeName;

    if (!move_uploaded_file($file['tmp_name'], $dest)) {
        throw new RuntimeException('Failed to store validated upload.');
    }
    chmod($dest, 0644);
    return $safeName;
}
```

Even if a user uploads a polyglot file, an Apache/Nginx rule disabling PHP execution inside `/content/` or `/uploads/` ensures the web server serves only static bytes.

---

## Auditing Writable Targets in /etc/sudoers

Once on the box as `nibbler`, checking `sudo -l` reveals a textbook privilege-escalation anti-pattern:

```bash
$ sudo -l
User nibbler may run the following commands on Nibbles:
    (root) NOPASSWD: /home/nibbler/personal/stuff/monitor.sh

$ stat -c "%U:%G %a %n" /home/nibbler/personal/stuff/monitor.sh
nibbler:nibbler 777 /home/nibbler/personal/stuff/monitor.sh
```

Even if `monitor.sh` had been `0755`, it lives inside `/home/nibbler/` and is owned by `nibbler:nibbler`. A user who owns either the script *or any parent directory* in the path can modify, rename, or replace the file before invoking `sudo /home/nibbler/personal/stuff/monitor.sh`, running arbitrary commands as `root`. Worse still, without `NOEXEC` or `env_reset` verification, any helper binaries invoked without absolute paths inside that script become `PATH`-hijacking targets as well.

---

## Hardening Upload Pipelines & Sudo Policies

Never permit `sudo` on files inside user home directories or writable paths. Move privileged maintenance scripts into root-owned system directories and enforce strict permissions:

```bash
# Move script out of /home and lock ownership + permissions
sudo install -o root -g root -m 0750 /home/nibbler/personal/stuff/monitor.sh /usr/local/sbin/monitor.sh

# Verify parent directory chain is strictly root-owned and non-writable
namei -l /usr/local/sbin/monitor.sh
```

In `/etc/sudoers.d/monitoring`, reference the immutable path with `NOEXEC` if the script does not need to spawn sub-shells, and validate the file:

- **Retire unmaintained CMS software:** Nibbleblog has been unmaintained for years; migrate active sites to patched platforms and delete `README`/changelog files from webroots.
- **Lock down `/admin.php`:** Enforce strong unique passphrases, MFA, and Nginx/fail2ban rate limiting on login endpoints.
- **Disable PHP in upload folders:** Add `php_flag engine off` (Apache) or `location ~* ^/uploads/.*\.php$ { return 403; }` (Nginx).
- **Audit every `sudoers` path:** Every target binary or script—and every parent directory from `/` down—must be owned by `root:root` and not writable by non-root users.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/behemoth/sui.gif)
