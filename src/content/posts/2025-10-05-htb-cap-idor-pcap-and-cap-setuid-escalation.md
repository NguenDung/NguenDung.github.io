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
readingTime: 5
---

Putting a packet-capture utility behind a web dashboard looks harmless on paper, yet two shortcuts routinely turn that convenience feature into a full host compromise: indexing `.pcap` artifacts with sequential integers and granting Linux capabilities directly to a general-purpose runtime so it can invoke `tcpdump` or bind low ports. **Hack The Box — Cap** isolates both mistakes cleanly, walking from an unauthenticated **Insecure Direct Object Reference (IDOR)** on capture downloads straight into local root via **`cap_setuid+eip`** on `/usr/bin/python3.8`.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Surface Mapping & Why Sequential Capture IDs Leak History

A port scan against the target exposes **FTP (21)**, **SSH (22)**, and a Python-backed **HTTP monitoring dashboard (80)**. Loading the web interface displays live interface counters (`ipconfig`, `netstat`) alongside a **Security Snapshot** button. Triggering a snapshot calls `/capture`, pauses briefly while a background capture runs, and redirects the browser to `/data/<id>` with a **Download** link pointing to `/download/<id>`.

```text
Browser ──GET /capture──▶ Flask App (runs capture, saves N.pcap)
   │
   └──GET /download/0──▶ Path lookup by raw integer ID (no session/owner check)
                              │
                              ▼
                        /var/.../0.pcap ──▶ Historical admin FTP session in cleartext
```

Two authorization failures stack together here:
1. **No session or ownership boundary:** Neither `/data/<id>` nor `/download/<id>` verifies whether a user is logged in or owns the requested snapshot.
2. **Predictable object references:** Because captures are numbered `0`, `1`, `2`, any new session landing on `/data/1` or `/data/2` immediately knows an earlier trace exists at `/data/0`.

---

## Inside `/download/0`: Parsing Cleartext FTP from the Wire

Downloading capture `0` returns an administrative trace recorded before our session started. When a web route maps an integer parameter directly onto a filename without an ownership check, historical operational traffic becomes public data:

```bash
$ curl -sS -o capture_0.pcap http://10.10.10.245/download/0
$ tshark -r capture_0.pcap -Y "ftp.request.command == USER || ftp.request.command == PASS" \
  -T fields -e frame.number -e ip.src -e ftp.request.command -e ftp.request.arg
14  192.168.196.1  USER  nathan
16  192.168.196.1  PASS  <redacted_cleartext_password>
```

Legacy FTP sends control-channel commands (`USER` and `PASS`) completely unencrypted over TCP port 21—even when passive data transfers (`PASV`) are used on ephemeral ports. Pulling that single packet pair out of `capture_0.pcap` reveals `nathan`'s password, and because that same credential was reused for SSH on port 22, a passive web IDOR converts directly into an interactive shell.

---

## How Linux File Capabilities (`cap_setuid+eip`) Bypass SUID Audits

Many hardening checklists stop at `find / -perm -4000 2>/dev/null` to hunt for SUID-root binaries. On modern Linux systems, that misses **POSIX file capabilities** stored in the `security.capability` extended attribute (`xattr`). Enumerating capabilities on Cap surfaces the escalation vector right away:

```bash
$ getcap -r / 2>/dev/null
/usr/bin/python3.8 = cap_setuid,cap_net_bind_service+eip
/usr/bin/ping = cap_net_raw+ep
/usr/lib/x86_64-linux-gnu/gstreamer1.0/gstreamer-1.0/gst-ptp-helper = cap_net_bind_service,cap_net_raw+ep
```

Linux splits traditional `root` authority into distinct capability bits tracked across three primary sets during `execve()`: **Permitted (`p`)** (the ceiling of capabilities a process may assume), **Effective (`e`)** (capabilities currently active in kernel permission checks), and **Inheritable (`i`)** (capabilities preserved across `execve` when combined with ambient/file masks). Under Linux `capabilities(7)` transformation rules, a binary with `F(permitted)` and `F(effective)` set receives those capabilities directly into the process's permitted and effective sets on execution—even when launched by an unprivileged UID.

Here, someone stamped **`cap_setuid,cap_net_bind_service+eip`** onto `/usr/bin/python3.8`, almost certainly so the Python web dashboard could bind port 80 and switch UIDs around `tcpdump`. Giving `cap_setuid` to a general-purpose scripting runtime is functionally indistinguishable from making Python SUID-root: any local user can invoke the `setuid(0)` syscall in one line and pivot to `uid=0`:

```bash
$ /usr/bin/python3.8 -c 'import os; os.setuid(0); print(f"uid={os.getuid()} euid={os.geteuid()}")'
uid=0 euid=0
```

You can also inspect active process capability masks inside a shell with `capsh --print` or `grep Cap /proc/self/status`, and decode any hex mask (`CapEff`, `CapPrm`, `CapBnd`) using `capsh --decode=<hex>`—where bit `7` (`0x80`) marks `cap_setuid` and bit `10` (`0x400`) marks `cap_net_bind_service`. Treat `cap_setuid`, `cap_setgid`, `cap_dac_override`, `cap_dac_read_search`, and `cap_sys_admin` on any interpreter (`python*`, `perl`, `ruby`, `node`) or editor/archiver (`vim`, `tar`, `gdb`) as immediate root-equivalent findings.

Note also how modern Linux kernels handle low-port binding: since Linux 4.11 (`net.ipv4.ip_unprivileged_port_start`), or by terminating TLS on Nginx/Envoy, application runtimes rarely need `cap_net_bind_service` at all—removing the usual excuse for attaching capabilities to a language binary.

---

## Subtle Failure Modes in Capability Hardening

Removing `cap_setuid` alone is not enough if the replacement setup introduces quieter gaps:

- **Leaving `cap_net_raw` on Python:** Even without `cap_setuid`, `cap_net_raw+ep` on `/usr/bin/python3.8` lets *any* local user open raw `AF_PACKET` sockets and sniff credentials off loopback or production interfaces. Packet capture should stay isolated inside Wireshark's `dumpcap`, owned by a dedicated `pcap` group (`chmod 750` + `cap_net_raw,cap_net_admin=eip`).
- **Breaking capabilities with `NoNewPrivileges=yes`:** In `systemd`, setting `NoNewPrivileges=yes` blocks file-capability elevation (`setcap`) for child processes. That is desirable for defense in depth, which is why privileged port binding should be passed via `AmbientCapabilities=` on the service unit rather than `setcap` on the global Python binary.

---

## Production Fixes: Opaque Tokens, Encrypted Transport & Scoped Units

Closing this attack chain cleanly requires fixing authorization, transport security, and privilege boundaries together:

1. **Enforce authenticated ownership and random UUIDs:** Replace sequential integers with `uuid4` identifiers bound to a server-side session owner:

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

2. **Retire cleartext FTP:** Replace port 21 FTP with **SFTP** (over SSH) or **FTPS**, and eliminate password reuse between service accounts and interactive logins.
3. **Strip Python capabilities and scope the systemd unit:** Remove file capabilities from the shared interpreter (`sudo setcap -r /usr/bin/python3.8`), terminate TLS behind Nginx, or grant `CAP_NET_BIND_SERVICE` strictly to the dedicated service account inside systemd:

```ini
[Service]
User=capmon
Group=capmon
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=yes
```

Verify remediation afterward by confirming `getcap -r /usr/bin/python* 2>/dev/null` returns nothing, and monitor `auditd` for unexpected `setuid` calls (`-a always,exit -F arch=b64 -S setuid -F a0=0 -F auid>=1000`) or `setxattr` writes targeting `security.capability`.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/crypto/sui.gif)
