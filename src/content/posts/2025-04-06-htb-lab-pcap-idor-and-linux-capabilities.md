---
title: "Hack The Box — Fixing PCAP IDOR Exposure & Auditing Linux Capabilities"
description: "Combined AppSec and Linux defense review: preventing sequential packet-capture download IDORs and avoiding dangerous cap_setuid grants on interpreters."
pubDate: "2025-05-14"
slug: "htb-lab-pcap-idor-and-linux-capabilities"
category: "Web"
series: "hackthebox"
seriesOrder: 9
difficulty: "Intermediate"
tags: ["hackthebox", "web", "idor", "wireshark", "priv-esc", "suid", "ssh"]
featured: false
comments: true
readingTime: 4
---

Halloo — **SuiiKawaii** here! 💙✨ Today we're reviewing **Hack The Box — Fixing PCAP IDOR Exposure & Auditing Linux Capabilities**, connecting two seemingly unrelated flaws—predictable packet-capture URLs in a web dashboard and over-privileged POSIX capabilities on Python—into a clean end-to-end hardening guide.

![Suisei Book](/assets/images/homelab/Suiw.gif)

---

## Lab Scenario: From Diagnostic Endpoint to Host Root

In diagnostic network portals (such as the classic HTB Cap pattern), operators trigger short `tcpdump` captures from a web UI and download `.pcap` files for triage. When the backend assigns sequential integers (`/download/1`, `/download/2`) without validating session ownership, a single unauthenticated or cross-tenant request to `/download/0` can expose historic traffic captures containing cleartext credentials. Once an attacker reuses those credentials over SSH, an over-permissive Linux capability like `cap_setuid` on `/usr/bin/python3` turns a low-privilege shell directly into `root`.

---

## Inspecting Exposed PCAPs & Why Cleartext Protocols Hurt

First, let's see what happens when diagnostic captures record unencrypted administrative traffic. Filtering a `.pcap` locally with `tshark` during a security audit quickly surfaces leaked credentials:

```bash
$ tshark -r capture-0.pcap -Y "ftp.request.command == USER || ftp.request.command == PASS || http.authorization" \
  -T fields -e frame.number -e ip.src -e ip.dst -e ftp.request.command -e ftp.request.arg
14  192.168.196.1   192.168.196.16  USER    nathan
16  192.168.196.1   192.168.196.16  PASS    Buck3tH4TF0RM3!
```

Even a 5-second packet capture taken during troubleshooting can capture `USER`/`PASS` commands, HTTP `Basic` headers, or internal session cookies. Treating `.pcap` files as "low-sensitivity telemetry" is a recurring mistake: packet captures are full credential stores.

---

## Eliminating Sequential IDORs in Flask Backends

The root cause of Insecure Direct Object Reference (**IDOR**) is trusting a client-supplied identifier without checking **authorization** (`who owns this resource?`) on the server. Replacing sequential integers with random UUIDs helps prevent casual enumeration, **but UUIDs alone are not access control**—you must enforce ownership checks on every request.

Compare a vulnerable Flask handler with a hardened implementation:

```python
import uuid
from pathlib import Path
from flask import Flask, abort, send_file
from flask_login import current_user, login_required

app = Flask(__name__)
CAPTURE_DIR = Path("/var/lib/netdiag/captures").resolve()

# HARDENED: non-sequential UUID key + strict server-side ownership enforcement
@app.get("/api/captures/<uuid:capture_id>/download")
@login_required
def download_capture(capture_id: uuid.UUID):
    record = db.get_capture_by_uuid(str(capture_id))
    if record is None:
        abort(404)

    # Enforce tenant/user ownership (or explicit admin role)
    if record.owner_id != current_user.id and not current_user.is_admin:
        abort(403)

    target = (CAPTURE_DIR / record.filename).resolve()
    if not target.is_relative_to(CAPTURE_DIR) or not target.is_file():
        abort(404)

    return send_file(target, as_attachment=True, download_name=f"{capture_id}.pcap")
```

Notice the three layered checks: authentication (`@login_required`), authorization (`record.owner_id == current_user.id`), and canonical path confinement (`is_relative_to(CAPTURE_DIR)`) to block path traversal.

---

## Auditing POSIX Capabilities (`cap_setuid` vs Least Privilege)

Linux capabilities split root's omnipotence into distinct kernel flags (`CAP_NET_RAW`, `CAP_NET_BIND_SERVICE`, `CAP_SETUID`, etc.) so services do not need full SUID-root binaries. However, granting `cap_setuid` to a general-purpose scripting runtime like Python, Perl, or Node.js is functionally identical to making that binary SUID-root—any local user can invoke `os.setuid(0)` and spawn a root shell.

Always scan production hosts for unexpected file capabilities:

```bash
$ getcap -r / 2>/dev/null
/usr/bin/ping = cap_net_raw+ep
/usr/bin/python3.11 = cap_setuid,cap_net_bind_service+eip

# Immediately strip dangerous interpreter capabilities
$ sudo setcap -r /usr/bin/python3.11
$ getcap /usr/bin/python3.11
```

If a Python web app legitimately needs to capture packets (`CAP_NET_RAW`) or bind port 80 (`CAP_NET_BIND_SERVICE`), **never** apply `setcap` to `/usr/bin/python3.11` itself (which affects every user on the system). Instead, grant scoped ambient capabilities solely to that service's dedicated systemd unit:

```ini
# /etc/systemd/system/netdiag.service
[Service]
User=netdiag
Group=netdiag
ExecStart=/usr/bin/python3.11 -m netdiag.server
AmbientCapabilities=CAP_NET_BIND_SERVICE CAP_NET_RAW
CapabilityBoundingSet=CAP_NET_BIND_SERVICE CAP_NET_RAW
NoNewPrivileges=yes
```

`CapabilityBoundingSet` ensures the service can never acquire `CAP_SETUID`, while `NoNewPrivileges=yes` prevents child processes from gaining privileges via SUID binaries. You can inspect a running daemon's live effective/permitted capability bitmasks at any time with `grep Cap /proc/$(pgrep -f netdiag.server)/status` and decode the hex mask using `capsh --decode=<HEX>` to verify `CAP_SETUID` is completely absent.

---

## Defense-in-Depth Summary

- **Authorize every download:** Gate packet captures behind authentication, ownership checks, and unguessable UUIDs, and expire captures automatically after triage.
- **Retire cleartext protocols:** Replace FTP, Telnet, and plain HTTP internal tools with SFTP, SSH keys, and TLS 1.3.
- **Keep interpreters capability-free:** Audit `getcap -r /` in CI/configuration management and fail builds if `cap_setuid`, `cap_dac_override`, or `cap_sys_admin` appear on shells or language runtimes.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
