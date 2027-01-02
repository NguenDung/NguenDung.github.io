---
title: "Hack The Box — Cap: PCAP IDOR Leaks & Auditing Linux `cap_setuid`"
description: "Why unauthenticated capture downloads leak cleartext FTP/HTTP credentials and how stray `cap_setuid+ep` on Python grants instant root."
pubDate: "2025-11-03"
slug: "htb-cap-idor-pcap-and-cap-setuid-escalation"
category: "Linux"
series: "hackthebox"
seriesOrder: 16
difficulty: "Beginner"
tags: ["hackthebox","linux","idor","wireshark","priv-esc"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ **Hack The Box — Cap** is one of the best beginner Linux machines because both stages mirror mistakes security engineers still catch in real production environments: an **Insecure Direct Object Reference (IDOR)** exposing internal packet captures, followed by a misconfigured **Linux file capability (`cap_setuid+ep`)** on a general-purpose Python interpreter.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Initial Recon & The Diagnostic Dashboard

Enumerating the target exposes three classic services: **FTP (21)**, **SSH (22)**, and a Python-backed **HTTP network monitoring dashboard (80)**. Browsing the dashboard reveals host interface telemetry (`ipconfig`, `netstat`) alongside a **Security Snapshot** button. Clicking it navigates to `/capture`, waits a few seconds while generating a live trace, and redirects to `/data/<id>` with a **Download** link pointing to `/download/<id>`.

Two design flaws jump out immediately:
1. The monitoring interface enforces **no authentication or session isolation**.
2. Capture identifiers increment sequentially (`1`, `2`, `3`), raising an obvious triage question: *what was recorded at `/data/0` before our session began?*

---

## Root Cause 1: IDOR on `/data/<id>` Exposing Cleartext FTP

Fetching `/download/0` serves an older diagnostic packet capture recorded earlier on the host. Because the Flask route resolves `.pcap` files purely by numeric path parameter without checking user identity or ownership, any unauthenticated visitor can download historical administrative traffic:

```bash
$ curl -sS -o capture_0.pcap http://10.10.10.245/download/0
$ tshark -r capture_0.pcap -Y "ftp.request.command == USER || ftp.request.command == PASS" \
  -T fields -e frame.number -e ip.src -e ftp.request.command -e ftp.request.arg
14  192.168.196.1  USER  nathan
16  192.168.196.1  PASS  <redacted_cleartext_password>
```

Because legacy FTP transmits usernames and passwords unencrypted over TCP port 21, inspecting `/download/0` exposes `nathan`'s credentials in cleartext. Worse, that exact password is reused on SSH (port 22), turning a passive web IDOR directly into interactive shell access.

---

## Root Cause 2: `cap_setuid+ep` on `/usr/bin/python3.8`

Inside an unprivileged shell, checking extended POSIX file capabilities (`getcap -r / 2>/dev/null`) uncovers the privilege-escalation root cause:

```bash
$ getcap -r / 2>/dev/null
/usr/bin/python3.8 = cap_setuid,cap_net_bind_service+eip
/usr/bin/ping = cap_net_raw+ep
/usr/lib/x86_64-linux-gnu/gstreamer1.0/gstreamer-1.0/gst-ptp-helper = cap_net_bind_service,cap_net_raw+ep
```

Linux **capabilities** break traditional monolithic `root` authority into granular flags across three sets: **Effective (`e`)**, **Permitted (`p`)**, and **Inheritable (`i`)**. Granting `cap_net_bind_service` lets a service bind privileged ports (`< 1024`) without running as `root`, while `cap_net_raw` allows raw packet capture. Here, however, an administrator granted **`cap_setuid+eip`** directly to `/usr/bin/python3.8`—most likely so the dashboard could drop or switch UIDs while invoking `tcpdump`.

Assigning `cap_setuid` to a general-purpose interpreter is functionally equivalent to making Python SUID-root. Any local user can call `os.setuid(0)` inside Python to elevate their process UID and spawn an interactive root shell:

```bash
$ /usr/bin/python3.8 -c 'import os; os.setuid(0); print(f"uid={os.getuid()} euid={os.geteuid()}")'
uid=0 euid=0
```

During host hardening reviews, treat `cap_setuid`, `cap_dac_override`, `cap_dac_read_search`, and `cap_sys_admin` on any scripting runtime (`python*`, `perl`, `ruby`, `node`) or shell/editor utility (`vim`, `tar`, `gdb`) as **critical local privilege escalation**.

---

## Remediation & Capability Hygiene

Hardening this architecture properly requires closing all three failure modes—authorization, cleartext protocols, and kernel capability sprawl:

1. **Enforce session-bound authorization and opaque IDs on diagnostic downloads:** Never derive file paths from sequential integers (`0`, `1`, `2`). Use random UUIDs tied to an authenticated owner record in server-side state:

```python
import uuid
from flask import abort, send_file, session

@app.route("/download/<uuid:capture_id>")
def download_capture(capture_id: uuid.UUID):
    user_id = session.get("user_id")
    if not user_id:
        abort(401)
    record = db.get_capture_for_user(str(capture_id), owner_id=user_id)
    if record is None:
        abort(403)
    return send_file(record.safe_path, as_attachment=True)
```

2. **Retire cleartext FTP and credential reuse:** Disable plain FTP in favor of **SFTP** (SSH subsystem) or **FTPS**, and enforce unique per-service credentials or SSH key authentication.
3. **Strip `cap_setuid` and isolate packet capture via systemd:** Remove all capabilities from Python (`sudo setcap -r /usr/bin/python3.8`), terminate port 80/443 behind Nginx, and delegate sniffing strictly to a dedicated `pcap` group owning `dumpcap` (`cap_net_raw,cap_net_admin=eip`). If a Python daemon truly needs low-port binding without root, scope it inside its systemd unit rather than stamping capabilities onto the global interpreter binary:

```ini
[Service]
User=capmon
Group=capmon
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=yes
```

After stripping `cap_setuid` and applying the systemd unit, re-run `getcap -r /usr/bin/python* 2>/dev/null` and confirm zero output is returned.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/crypto/sui.gif)
