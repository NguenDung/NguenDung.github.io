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
readingTime: 5
---

Exposing a firewall's administration panel on an untrusted interface inverts the entire network trust model: the appliance responsible for enforcing segmentation ends up running a PHP-backed `lighttpd` web server as `root` on the very subnet attackers reach first. **HTB — Sense** is a clean beginner study in why perimeter appliances require strict management-plane isolation alongside patch discipline—even when the initial leak looks as mundane as a stray `.txt` note in the webroot.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## Inverted Trust Boundaries on a Perimeter Appliance

Sense runs an unpatched **pfSense 2.1.3-RELEASE** firewall on FreeBSD with its HTTPS WebConfigurator listening directly on the external subnet (`10.10.10.60`). Unlike a typical Linux web application sandboxed under `www-data`, pfSense's PHP GUI must rewrite `pf` packet filters, configure interfaces, and restart system daemons—so `lighttpd` runs directly with **`root` privileges**. That removes the local privilege-escalation barrier entirely: any authenticated command-injection bug in the WebGUI collapses straight into a root shell on the firewall itself:

```text
[Untrusted / External Subnet]
         │
         ├──HTTPS (443/tcp)──▶ lighttpd (runs as root on FreeBSD)
         │                         ├── /system-users.txt (leaks creds)
         │                         └── /status_rrd_graph_img.php?database=...
         │                                     │
         │                              /bin/sh -c "rrdtool ... <user input>"
         │                                     ▼
         │                               root shell (CVE-2014-4688)
         │
[Isolated Management VLAN / VPN Bastion] ◀── Where 443/tcp & 22/tcp belong
```

Two operational slips turn this exposure into a full compromise: leaving administrative text files inside the live document root, and running a known unpatched release (`2.1.3-RELEASE`). Even when an appliance sits inside an internal lab or DMZ, treating an administrative web portal as "safe enough" without network segmentation leaves the entire firewall control plane one leaked credential away from takeover.

---

## Webroot Hygiene Leaks: Why Plaintext Notes Belong Nowhere Near `/usr/local/www`

Automated directory scanning for `.txt`, `.bak`, and `.old` extensions remains one of the highest-yield checks against legacy appliances. Even when TLS is enabled, `lighttpd` serves any static file sitting inside its document root unless explicitly denied:

```bash
# Audit exposed .txt / .bak artifacts on the exposed WebConfigurator port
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

Operational reminders, changelogs, and credential notes never belong in `/usr/local/www` or `/var/www/html`, and neither `robots.txt` nor non-linked filenames prevent discovery. Worse, exposing `changelog.txt` alongside HTTP `Server` response headers (`curl -skI https://10.10.10.60/ | grep -i server`) lets scanners fingerprint the exact pfSense `2.1.3-RELEASE` build before attempting authentication. Even if `rohit`'s password had been stronger, unauthenticated release fingerprinting immediately tells an attacker which historical CVEs apply once any credential or session token is obtained.

---

## Inside `CVE-2014-4688`: Shell Interpolation in `status_rrd_graph_img.php`

Once signed into the WebConfigurator with `rohit` and the vendor default password (`pfsense`), the RRD graphing endpoint (`status_rrd_graph_img.php`) triggers a classic OS command injection (`CVE-2014-4688`).

Under the hood, PHP's `exec()` does not invoke `rrdtool` directly—it passes the concatenated command string to `/bin/sh -c`. When `$_GET['database']` is interpolated raw into that string, shell metacharacters (`;`, `|`, `&`, or `$(...)`) split the single `rrdtool` invocation into arbitrary shell commands executed under `lighttpd`'s `root` UID.

Compare the vulnerable interpolation pattern against an allowlist-enforced handler:

```php
<?php
// VULNERABLE: Direct interpolation of query parameter into /bin/sh -c
// $database = $_GET['database'];
// exec("/usr/local/bin/rrdtool graph - ... /var/db/rrd/{$database}", $out);

// HARDENED: Strict basename + explicit allowlist + escapeshellarg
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

Notice an important edge case in PHP and C command wrappers: **`escapeshellarg()` alone is not a complete defense**. It wraps the string in single quotes so `/bin/sh` cannot split commands on `;` or `|`, **but** if user input reaches an unvalidated argument position starting with `-` or `--`, an attacker can still perform **argument injection** against the target binary (`rrdtool --option`). Pairing strict `in_array(..., true)` allowlisting—or bypassing `/bin/sh` completely via `proc_open(['/usr/local/bin/rrdtool', 'graph', '-', ...], ...)` so the kernel `execve()` syscall receives an explicit `argv[]` array without invoking a shell—eliminates both shell and argument injection.

---

## Hardening the Management Plane: `pf` Rules, Web Server ACLs & Verification

Upgrading pfSense beyond `2.1.4` patches `CVE-2014-4688`, yet architectural isolation matters just as much: an attacker sitting on a WAN or guest subnet should never receive a TCP `SYN-ACK` from the firewall admin portal in the first place.

Bind SSH (`22/tcp`) and WebConfigurator (`443/tcp`) strictly to a dedicated **Management VLAN** (`MGMT_NET`) or WireGuard/OpenVPN bastion using explicit packet-filter rules:

```text
# /etc/pf.conf isolation rule: permit WebGUI only from dedicated Management VLAN
mgmt_net = "10.99.10.0/24"
wan_if   = "em0"
mgmt_if  = "em2"

block in quick on $wan_if proto tcp to ($wan_if) port { 22, 80, 443 }
pass  in quick on $mgmt_if proto tcp from $mgmt_net to ($mgmt_if) port 443 keep state
```

At the web tier, configure `lighttpd` (or `nginx`) to reject unintended text, backup, or version-control artifacts even on the internal management network:

```conf
# lighttpd.conf webroot hygiene rule
url.access-deny = ( "~", ".inc", ".bak", ".old", ".txt", ".log", ".git" )
```

Verify both controls from an untrusted segment and locally on the appliance after deployment: `curl -skI --connect-timeout 3 https://<wan_ip>/` should time out or drop cleanly from the WAN side, while `pfctl -sr` and `sockstat -4 -l` on the FreeBSD host confirm `lighttpd` and `sshd` are bound exclusively to the management interface (`em2`) with no wildcard `*:443` or WAN pass rules.

---

## Operational Hardening Checklist

- **Isolate management planes:** Restrict firewall WebGUIs and SSH daemons to a segmented management VLAN or VPN jump host—never expose them on WAN interfaces.
- **Patch perimeter appliances on schedule:** Firewalls sit at your highest-impact trust boundary; track vendor security advisories, maintain tested rollback snapshots before upgrades, and automate firmware/package inventory checks across every edge device.
- **Keep operational notes out of webroots:** Never leave `.txt` notes, changelogs, or backup archives inside `/usr/local/www` or `/var/www/html`, and verify automated deployment scripts do not stage temporary files in public directories.
- **Replace vendor defaults & enforce MFA:** Rotate default passwords (`pfsense`, `admin`) immediately upon provisioning and require hardware-backed or TOTP MFA on administrative portals.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
