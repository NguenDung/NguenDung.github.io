---
title: "HTB — Sense: Firewall Management Plane Isolation & Patch Discipline"
description: "Isolating firewall admin interfaces onto dedicated management VLANs — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-10-20"
slug: "htb-sense-pfsense-patching-and-dir-hygiene"
category: "Web"
series: "hackthebox"
seriesOrder: 20
difficulty: "Beginner"
tags: ["hackthebox", "web", "networking", "recon"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 4
---

Hello everyone — **SuiiKawaii** here! 💙✨ Today we're reviewing **HTB — Sense**, one of Hack The Box's clearest beginner lessons on why a perimeter firewall's web admin interface must *never* sit exposed alongside stray backup files on untrusted network segments.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## Box Overview & Management-Plane Exposure

Sense runs an unpatched **pfSense 2.1.3-RELEASE** appliance whose HTTPS WebConfigurator is reachable directly from the external test subnet (`10.10.10.60`). Because pfSense's `lighttpd` web interface runs with `root` privileges on FreeBSD to manage interfaces and packet filters, any authenticated Remote Code Execution (RCE) vulnerability in the WebGUI immediately compromises the entire firewall!

The intrusion chain splits into two straightforward missteps:

1. **Webroot Hygiene Leak:** Two plaintext administrative files (`changelog.txt` and `system-users.txt`) were left sitting directly inside the webroot, leaking default/override credentials (`rohit` / `pfsense`).
2. **Unpatched Command Injection (`CVE-2014-4688`):** Once signed in, the RRD graphing endpoint (`status_rrd_graph_img.php`) passed the `database` query parameter into a shell pipeline without sanitization, turning a monitoring chart into a `root` shell.

---

## Reconnaissance: Directory Leaks & Credential Exposure

Directory enumeration focusing on `.txt` and `.bak` extensions quickly surfaces files an administrator never meant to publish. In an authorized lab assessment, checking webroot hygiene with `gobuster` and `curl` reveals the stray credential note:

```bash
# Audit exposed .txt artifacts on the exposed WebConfigurator port
gobuster dir -u https://10.10.10.60 -k -w /usr/share/wordlists/dirb/common.txt -x txt,bak

# Inspect discovered artifact safely
curl -sk https://10.10.10.60/system-users.txt
```

```text
===============================================================
/changelog.txt        (Status: 200) [Size: 105]
/system-users.txt     (Status: 200) [Size: 82]
===============================================================
$ curl -sk https://10.10.10.60/system-users.txt
rohit - company defaults
```

Leaving operational notes, changelogs, or credential reminders inside a live document root turns brute-force recon into effortless credential access.

---

## Root Cause: Unsanitized Shell Arguments in RRD Graphing

Inside legacy pfSense (`status_rrd_graph_img.php`), the backend built an `rrdtool` shell command by interpolating `$_GET['database']` directly into a command string. When an attacker controls part of a shell string, injecting command separators (`;`, `&&`, `|`, or command substitution) breaks out of `rrdtool` arguments and executes arbitrary OS commands as `root`.

Compare the insecure string interpolation pattern with a hardened PHP implementation that validates against an explicit allowlist of `.rrd` files and never invokes a raw shell with untrusted input:

```php
<?php
// VULNERABLE: Direct interpolation of query parameter into shell command
// $database = $_GET['database'];
// exec("/usr/local/bin/rrdtool graph - ... /var/db/rrd/{$database}", $out);

// HARDENED: Strict basename + allowlist validation + escapeshellarg
$requested = basename((string)($_GET['database'] ?? ''));
$allowed_rrds = ['wan-traffic.rrd', 'lan-traffic.rrd', 'system-processor.rrd'];

if (!in_array($requested, $allowed_rrds, true)) {
    http_response_code(400);
    exit('Invalid RRD database target');
}

$safe_path = '/var/db/rrd/' . $requested;
$cmd = '/usr/local/bin/rrdtool graph - ' . escapeshellarg($safe_path);
exec($cmd, $output, $status);
```

Even better than `escapeshellarg()`, modern tooling avoids shell invocation entirely by passing argument arrays (`proc_open($argvArray, ...)`), ensuring metacharacters are never interpreted by `/bin/sh`.

---

## Network Isolation & Hardening Configuration

Patching `CVE-2014-4688` (upgrading pfSense beyond `2.1.4`) closes the command injection bug, **but architecture matters just as much**: an attacker on the WAN or guest Wi-Fi should never even see the firewall login page.

Restrict the management plane (`443/tcp`, `22/tcp`) to a dedicated **Management VLAN** (`MGMT_NET`) or wireguard/VPN bastion using explicit packet-filter rules:

```text
# /etc/pf.conf style isolation rule: permit WebGUI only from dedicated Management VLAN
mgmt_net = "10.99.10.0/24"
wan_if   = "em0"
mgmt_if  = "em2"

block in quick on $wan_if proto tcp to ($wan_if) port { 22, 80, 443 }
pass  in quick on $mgmt_if proto tcp from $mgmt_net to ($mgmt_if) port 443 keep state
```

At the web server tier (`lighttpd` or `nginx`), explicitly deny access to `.txt`, `.bak`, `.old`, `.sql`, and `.git` paths so accidental admin drops cannot be fetched over HTTP:

```conf
# lighttpd.conf webroot hygiene rule
url.access-deny = ( "~", ".inc", ".bak", ".old", ".txt", ".log", ".git" )
```

---

## Beginner Remediation Checklist

- **Isolate management planes:** Bind firewall WebGUIs and SSH daemons exclusively to a segmented management VLAN or VPN jump host—never expose them on WAN interfaces.
- **Patch perimeter appliances promptly:** Firewalls sit at your highest-impact trust boundary; subscribe to vendor security advisories and automate version inventory checks.
- **Keep secrets out of webroots:** Never store `.txt` notes, database dumps, or backup archives inside `/usr/local/www` or `/var/www/html`.
- **Replace default passwords & enable MFA:** Immediately change vendor defaults (`pfsense`, `admin`) and enforce hardware-backed or TOTP MFA on administrative portals.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
