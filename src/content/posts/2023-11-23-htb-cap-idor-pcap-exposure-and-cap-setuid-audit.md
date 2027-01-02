---
title: "HTB — Cap: Fixing Sequential PCAP IDOR & Auditing Python Linux Capabilities"
description: "Authorizing diagnostic downloads and auditing getcap -r / for stray cap_setuid — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-12-24"
slug: "htb-cap-idor-pcap-exposure-and-cap-setuid-audit"
category: "Forensics"
series: "hackthebox"
seriesOrder: 27
difficulty: "Beginner"
tags: ["hackthebox", "forensics", "idor", "wireshark"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 4
---

Konmachi~! **SuiiKawaii** here! 💙✨ **HTB — Cap** is a classic beginner challenge with a sharp lesson for both web developers and Linux sysadmins: an innocent network-diagnostic dashboard leaks plaintext credentials via an Insecure Direct Object Reference (IDOR), and an overly generous Linux capability (`cap_setuid`) on the Python interpreter turns a standard shell into instant `root`.

![Suisei Intro](/assets/images/formulaone/suipad.gif)

---

## Case Overview: Diagnostic Portal Meets Over-Privileged Runtime

In **Cap**, a Flask web application gives users a quick interface to view `ifconfig`/`netstat` snapshots and trigger short packet captures (`tcpdump`), saving each capture sequentially as `0.pcap`, `1.pcap`, `2.pcap`, and so on under routes like `/data/<id>` and `/download/<id>`.

Two separate engineering mistakes combine into a full host compromise:
1. **Unauthenticated sequential IDOR:** Capture IDs increment deterministically from `0`, and `/data/0` or `/download/0` never verifies *who* owns that capture. Anyone visiting the dashboard can step backward from their newly generated capture ID (say, `/data/5`) to `/data/0` and download an administrator's earlier session capture.
2. **Stray `cap_setuid` on Python:** Because the Flask backend needed privileges to run packet captures directly, someone granted `cap_setuid+ep` to `/usr/bin/python3.8` instead of isolating packet capture into a dedicated helper. Any local user who can invoke that Python binary can call `os.setuid(0)` to become `root`.

---

## Inspecting Packet Captures with `tshark`

When triaging a leaked or archived `.pcap` in a lab, `tshark` quickly reveals why unencrypted protocols inside diagnostic captures are so sensitive. Checking protocol hierarchy and filtering for cleartext auth headers immediately surfaces exposed sessions:

```bash
# Integrity hash and protocol summary for a lab capture
sha256sum capture_0.pcap
tshark -r capture_0.pcap -q -z io,phs

# Check for cleartext FTP credentials or HTTP Basic/Authorization headers
tshark -r capture_0.pcap \
  -Y "ftp.request.command == USER || ftp.request.command == PASS || http.authorization" \
  -T fields -e frame.number -e ip.src -e ip.dst -e ftp.request.command -e ftp.request.arg
```

Sample output from a lab triage run:

```text
14  192.168.196.1   192.168.196.16   USER    nathan
15  192.168.196.16  192.168.196.1    
16  192.168.196.1   192.168.196.16   PASS    Buck3tH4TF0RM3!
```

Even a 5-second diagnostic capture can record cleartext FTP logins, internal API tokens, or session cookies—which is why `.pcap` artifacts must be treated as highly confidential data, never exposed via guessable URLs.

---

## Fixing Sequential PCAP IDOR in Flask

To close the IDOR permanently, replace predictable integers with cryptographically random UUIDs, bind every capture metadata record to `session["user_id"]`, and enforce authorization on both metadata views and file downloads:

```python
import uuid
from pathlib import Path
from flask import Flask, abort, send_from_directory, session

app = Flask(__name__)
CAPTURE_DIR = Path("/var/lib/netdiag/captures").resolve()

# In-memory/DB mapping of capture_uuid -> owner_user_id
CAPTURE_OWNERS: dict[str, str] = {}


def create_capture_id(user_id: str) -> str:
    # Unpredictable UUIDv4 eliminates sequential enumeration (/data/0, /data/1...)
    capture_id = str(uuid.uuid4())
    CAPTURE_OWNERS[capture_id] = user_id
    return capture_id


@app.route("/download/<uuid:capture_id>")
def download_capture(capture_id: uuid.UUID):
    current_user = session.get("user_id")
    if not current_user:
        abort(401)

    cid = str(capture_id)
    if CAPTURE_OWNERS.get(cid) != current_user:
        abort(403)

    filename = f"{cid}.pcap"
    target = (CAPTURE_DIR / filename).resolve()
    if target.parent != CAPTURE_DIR or not target.is_file():
        abort(404)

    return send_from_directory(CAPTURE_DIR, filename, as_attachment=True)
```

Using Flask's `<uuid:capture_id>` converter alongside a strict ownership check and `.resolve()` parent verification stops both horizontal enumeration and path traversal in one clean handler.

---

## Auditing Python & Linux Capabilities (`cap_setuid`)

Linux capabilities break `root` power into fine-grained privileges (`CAP_NET_RAW`, `CAP_NET_BIND_SERVICE`, `CAP_SETUID`, etc.). Unfortunately, granting `cap_setuid+ep` to a general-purpose scripting runtime (`python3`, `perl`, `ruby`, `node`) is functionally identical to making that interpreter SUID-root—any user able to launch it can switch their UID to `0` in one line.

Audit your host regularly with `getcap` and strip dangerous capabilities immediately:

```bash
# 1. Enumerate all files with Linux capabilities across the filesystem
getcap -r / 2>/dev/null

# Example risky finding:
# /usr/bin/python3.8 cap_setuid,cap_net_bind_service=eip

# 2. Remove stray capabilities from the Python interpreter
sudo setcap -r /usr/bin/python3.8

# 3. Verify capabilities are cleared
getcap /usr/bin/python3.8
```

If a diagnostic service legitimately needs packet capture without full root, isolate `tcpdump` (not Python) via a dedicated `pcap` group and narrow network capabilities—or better, delegate capture to a separate daemon with `AmbientCapabilities=CAP_NET_RAW CAP_NET_ADMIN` inside a locked-down systemd unit:

```ini
# /etc/systemd/system/netdiag-capture.service
[Service]
User=netdiag
Group=netdiag
AmbientCapabilities=CAP_NET_RAW CAP_NET_ADMIN
CapabilityBoundingSet=CAP_NET_RAW CAP_NET_ADMIN
NoNewPrivileges=yes
ProtectSystem=strict
ReadWritePaths=/var/lib/netdiag/captures
```

---

## Remediation Checklist

- **Replace sequential IDs on sensitive resources:** Never expose auto-incrementing database keys or filenames for PCAPs, invoices, or logs; use UUIDs plus server-side ownership checks.
- **Audit `getcap -r /` in baseline configuration management:** Alert whenever `cap_setuid`, `cap_setgid`, `cap_dac_override`, or `cap_sys_admin` appears on any shell, editor, or language interpreter.
- **Retire cleartext protocols:** Replace FTP and unencrypted HTTP admin endpoints with SFTP/FTPS and TLS so passive network captures cannot harvest plaintext credentials.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/re/sui.gif)
