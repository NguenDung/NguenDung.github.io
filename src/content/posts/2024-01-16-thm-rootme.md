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
readingTime: 5
---

Whenever an application validates a filename with one rule and the web server routes it to an interpreter with another, attackers live in the gap between the two parsers. TryHackMe's **RootMe** is a remarkably clean illustration of that pattern on the web side, paired with an equally instructive kernel-level privilege mistake once you land on the Linux host: an extension-denylist upload filter in PHP/Apache followed by a SUID-root Python interpreter.

![Suisei Focus](/assets/images/picoctf/suisei-3.gif)

---

## Attack Surface Discovery

Enumerating TCP services and probing web paths maps out a minimal Ubuntu/Apache target:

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

Two findings immediately reinforce each other: `/panel/` accepts unauthenticated file uploads, and `/uploads/` has Apache directory indexing (`Options +Indexes`) enabled. Notice the `301` redirects on both paths—Apache redirects `/panel` to `/panel/` whenever a directory exists on disk, and `nmap -sV` confirms `Apache/2.4.29` on Ubuntu where PHP typically runs via `mod_php` (`libapache2-mod-php`). Even if a backend tried to obfuscate uploaded filenames with timestamps or predictable hashes, an open `/uploads/` directory index hands every stored filename straight back over HTTP.

---

## Why Extension Denylists Break Against Apache `mod_php`

Submitting files to `/panel/` shows the exact parser mismatch: the PHP handler rejects `.php` filenames, yet Apache's `mod_php` configuration maps a broader family of suffixes—such as `.php5` and `.phtml`—to the PHP interpreter:

```text
Multipart Upload ──► PHP Denylist Check       ──► /var/www/html/uploads/ ──► HTTP GET /uploads/x.phtml
                     ("$ext === 'php'" only)                                      │
                            │                                                     ▼
                     rejects .php,                                      Apache mod_php matches
                     allows .phtml / .php5                              .phtml -> executes as www-data
```

Denylists fail repeatedly in Apache/PHP stacks for four practical reasons:
1. **Handler sprawl:** Debian and Ubuntu's `mods-enabled/php*.conf` commonly uses `<FilesMatch ".+\.ph(ar|p|tml)$">` (or older rules registering `.php3`, `.php4`, `.php5`, and `.php7`), so blocking only `.php` leaves executable extensions wide open—and case-insensitive filesystems ignore uppercase variants like `.PhP`.
2. **`AddHandler` double-extension traps:** Misconfigured Apache rules using `AddHandler application/x-httpd-php .php` evaluate *any* filename containing `.php.` (such as `avatar.php.jpg`) as PHP—even when the trailing extension passes an allowlist.
3. **Client-controlled metadata & polyglots:** Checking `$_FILES['fileUpload']['type']` merely reads the client's `Content-Type` header in `multipart/form-data`, which anyone can forge with `curl -F`. Worse, a file starting with `GIF89a;` followed by `<?php ... ?>` passes naive magic-byte checks too, unless the server re-encodes images cleanly (for example with GD or ImageMagick) to strip trailing payloads.
4. **`.htaccess` overrides:** If Apache allows `.htaccess` (`AllowOverride All`) inside an upload directory, uploading a custom `.htaccess` with `AddType application/x-httpd-php .txt` turns plain text files into executable PHP.

A durable upload pipeline checks content with `finfo` (and re-encodes user images when feasible), verifies that `move_uploaded_file()` only handles genuine PHP HTTP uploads rather than arbitrary local paths, enforces a strict extension allowlist, generates an opaque random filename, and stores files **outside** the webroot—serving them back either through a separate static object-storage origin or a download controller setting `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff` so even uploaded `.html` or `.svg` files cannot trigger stored XSS:

```php
<?php
// VULNERABLE: denylist only rejects exact ".php" and keeps user filename
$ext = strtolower(pathinfo($_FILES['fileUpload']['name'], PATHINFO_EXTENSION));
if ($ext === 'php') { die('PHP not allowed!'); }

// HARDENED: magic-byte MIME allowlist, random UUID filename, outside webroot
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

If static uploads must sit under `/var/www/html/uploads`, disable script execution and directory listing explicitly at the Apache directory level:

```apache
<Directory "/var/www/html/uploads">
    Options -Indexes -ExecCGI
    AllowOverride None
    <IfModule mod_php7.c>
        php_flag engine off
    </IfModule>
    AddType text/plain .php .php3 .php4 .php5 .phtml .phar
</Directory>
```

---

## How SUID-Root Elevation Works in the Kernel

After landing a shell as `www-data`, auditing privilege boundaries starts with locating binaries carrying the **set-user-ID (`04000`)** bit:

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

When `execve()` launches an ELF binary owned by `root` with the `04000` bit set, the Linux kernel compares real UID (`ruid`), effective UID (`euid`), and saved set-user-ID (`suid`): it preserves `ruid` as `www-data` while elevating `euid` and `suid` to `0`. Simultaneously, the kernel sets `AT_SECURE=1` in the process's auxiliary vector so the dynamic linker strips `LD_PRELOAD` and `LD_LIBRARY_PATH`, preventing an unprivileged caller from injecting shared libraries into a privileged binary.

Standard Linux distributions never mark general-purpose interpreters (`python`, `perl`, `bash`, `awk`, `find`) SUID-root. Notice an interesting kernel quirk as well: on Ubuntu, `/bin/sh` (`dash`) drops `euid` back to `ruid` at startup unless explicitly passed `-p`, whereas `python` retains `euid=0` and exposes `os.setuid(0)` directly to set `ruid=0` too. Why does this mistake still appear on real hosts? Because Linux ignores the SUID bit on `#!` interpreted scripts to avoid race conditions, so careless administrators occasionally run `chmod u+s /usr/bin/python` as a shortcut for one maintenance task—accidentally handing full `root` execution to every local account and compromised web service on the box.

---

## Baseline Drift Checks, Capabilities, and Detection

Clean up the immediate flaw by stripping the bit (`chmod u-s /usr/bin/python`), then put preventive and detective controls in place. Before trusting a host baseline, cross-check installed binaries against package manager checksums (`dpkg -V` or `debsums -s`) so modified system executables stand out immediately alongside unexpected SUID bits:

```bash
# 1. Diff live SUID binaries against an approved host baseline
comm -23 \
  <(find / -perm -4000 -type f 2>/dev/null | sort) \
  <(printf "/bin/mount\n/bin/su\n/bin/umount\n/usr/bin/passwd\n/usr/bin/sudo\n" | sort)

# 2. Audit file capabilities (prefer narrow caps over full SUID-root)
getcap -r / 2>/dev/null
```

- **Use narrow Linux capabilities:** Utilities that need one specific kernel privilege (like `ping` opening raw ICMP sockets) should hold `cap_net_raw+ep` rather than full `euid=0`—and never assign `cap_setuid+ep` or SUID to any interpreter.
- **Monitor drift and anomalous child processes:** Enable `auditd` rules on `chmod`/`fchmodat` (`-S chmod,fchmodat -F auid!=4294967295 -k perm_mod`) and alert if the Apache/PHP worker (`uid=33`) spawns an interactive shell (`/bin/sh`, `/bin/bash`, or `python -c`).

---

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/crypto/sui.gif)
