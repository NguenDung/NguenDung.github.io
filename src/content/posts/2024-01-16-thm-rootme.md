---
title: "TryHackMe — RootMe"
description: "Walkthrough notes for TryHackMe RootMe: web path discovery, why extension-blacklist upload checks fail, and auditing unexpected SUID binaries on Linux."
pubDate: "2024-02-19"
slug: "thm-rootme"
category: "Web"
series: "tryhackme"
seriesOrder: 4
difficulty: "Beginner"
tags: ["tryhackme", "web", "file-upload", "suid", "priv-esc", "nmap", "ssh"]
officialUrl: "https://tryhackme.com/room/rrootme"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **RootMe** is one of the cleanest beginner boxes on TryHackMe because it pairs two foundational web-to-root failures without noisy rabbit holes: an extension-denylist upload bypass in PHP/Apache and a misconfigured SUID interpreter binary on Linux.

![Suisei Focus](/assets/images/picoctf/suisei-7.gif)

---

## Target Footprint & Service Discovery

Starting with TCP service enumeration and web content discovery reveals a minimal Ubuntu/Apache footprint:

```bash
$ nmap -sC -sV -Pn 10.10.118.45
PORT   STATE SERVICE VERSION
22/tcp open  ssh     OpenSSH 7.6p1 Ubuntu 4ubuntu0.3
80/tcp open  http    Apache httpd 2.4.29 ((Ubuntu))
|_http-title: HackIT - Home

$ gobuster dir -u http://10.10.118.45 -w /usr/share/wordlists/dirb/common.txt
/panel                (Status: 301) [Size: 312]
/uploads              (Status: 301) [Size: 314]
/css                  (Status: 301) [Size: 308]
/js                   (Status: 301) [Size: 307]
```

Two endpoints matter immediately: `/panel/` serves an unauthenticated file upload form, and `/uploads/` exposes an Apache directory index (`Options +Indexes`) showing every uploaded file directly over HTTP. In real web assessments, publicly browsable upload directories turn blind file-write bugs into immediate remote code execution because an attacker does not even need to guess randomized filenames or leak storage paths.

---

## Dissecting the Broken Upload Filter on `/panel/`

Testing `/panel/` reveals why **extension denylists fail**: the upload handler rejects files ending in `.php`, returning a validation error, yet Apache's `mod_php` configuration (`application/x-httpd-php`) still executes alternative PHP extensions such as `.php5` or `.phtml`. Worse, the server stores uploaded files directly inside the webroot (`/var/www/html/uploads/`) under their user-supplied filename without inspecting magic bytes, re-encoding images, or stripping executable handlers.

Why do denylists break so consistently in PHP and Apache deployments? Because the web server's MIME-to-handler mapping (`mime.types` and `mods-enabled/php*.conf`) often recognizes multiple extensions (`.php3`, `.php4`, `.php5`, `.php7`, `.phtml`, `.phar`) or case variations, while application code typically checks only one literal string. Relying on `$_FILES['fileUpload']['type']` is equally fragile because the `Content-Type` header in a `multipart/form-data` request is completely client-controlled.

Compare a fragile denylist against a proper upload pipeline:

```php
<?php
// VULNERABLE: denylist only rejects exact ".php" and trusts user filename
$ext = strtolower(pathinfo($_FILES['fileUpload']['name'], PATHINFO_EXTENSION));
if ($ext === 'php') { die('PHP not allowed!'); }

// HARDENED: strict MIME + extension allowlist, random UUID, outside webroot
$allowed = ['image/jpeg' => 'jpg', 'image/png' => 'png'];
$finfo = new finfo(FILEINFO_MIME_TYPE);
$mime = $finfo->file($_FILES['fileUpload']['tmp_name']);
if (!isset($allowed[$mime])) {
    http_response_code(400);
    exit('Unsupported media type.');
}
$safeName = bin2hex(random_bytes(16)) . '.' . $allowed[$mime];
move_uploaded_file($_FILES['fileUpload']['tmp_name'], '/var/app/uploads/' . $safeName);
```

Even if an application strictly needs to serve static uploads from Apache, the upload directory itself must disable script execution completely so no uploaded payload can ever be interpreted server-side:

```apache
<Directory "/var/www/html/uploads">
    Options -Indexes -ExecCGI
    AllowOverride None
    <IfModule mod_php7.c>
        php_flag engine off
    </IfModule>
    AddType text/plain .php .php5 .phtml .phar
</Directory>
```

---

## Auditing SUID Binaries on the Host

Once inside the low-privilege `www-data` shell, checking for privilege-escalation vectors means auditing binaries with the **set-user-ID (`04000`)** permission bit set. When a file owned by `root` has SUID enabled, the kernel sets the process's effective UID (`euid`) to `0` at `execve()` time regardless of who launched it:

```bash
$ find / -user root -perm -4000 -type f 2>/dev/null | sort
/bin/mount
/bin/ping
/bin/su
/bin/umount
/usr/bin/chfn
/usr/bin/newgrp
/usr/bin/passwd
/usr/bin/python
/usr/bin/sudo
```

Seeing `/usr/bin/python` on that list is an immediate red flag. Standard distributions never ship general-purpose language interpreters (`python`, `perl`, `bash`, `awk`, `find`) with SUID-root, because any user can invoke `os.setuid(0)` inside an inline `-c` script and drop straight into a root shell. Even when a developer adds SUID to a wrapper script or interpreter temporarily to let a web service run a privileged diagnostic task, Linux ignores SUID on `#!` scripts and administrators often mistakenly set SUID directly on the interpreter binary instead—exposing the entire host to every local account.

---

## Hardening & Baseline Drift Checks

To prevent SUID drift in production, strip unexpected SUID bits (`chmod u-s /usr/bin/python`) and integrate an automated package baseline check into configuration management so unapproved SUID binaries trigger an alert immediately:

```bash
# Verify file mode against Debian/Ubuntu package metadata and list non-standard SUID files
comm -23 \
  <(find / -perm -4000 -type f 2>/dev/null | sort) \
  <(printf "/bin/mount\n/bin/su\n/bin/umount\n/usr/bin/passwd\n/usr/bin/sudo\n" | sort)
```

Whenever a legitimate utility truly needs one narrow privileged operation (such as `ping` opening raw ICMP sockets), prefer granular Linux capabilities (`setcap cap_net_raw+ep /bin/ping`) instead of full SUID-root—and never grant capabilities or SUID bits to interpreters.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
