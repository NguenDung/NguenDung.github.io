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
readingTime: 5
---

Network diagnostic portals are often built as "temporary" internal helpers—just a quick Flask route wrapping `ifconfig`, `netstat`, and a five-second `tcpdump`. The problem is that even five seconds of raw Ethernet capture can hold more plaintext secrets than a database table, and giving the web runtime elevated Linux capabilities to sniff packets turns an authorization bug directly into `root`. That two-part chain is the core engineering lesson in **HTB — Cap**.

![Suisei Intro](/assets/images/formulaone/suipad.gif)

---

## From "Harmless" Diagnostics to Root: The Two-Step Chain

In **Cap**, a diagnostic web dashboard triggers packet captures on demand and stores each `.pcap` sequentially (`0.pcap`, `1.pcap`, `2.pcap`) behind routes such as `/data/<id>` and `/download/<id>`. Two independent shortcuts turn convenience into full host compromise:

```text
GET /data/5 (new capture) ─▶ step back to /data/0 (no ownership check)
                                     │
                 download 0.pcap ◀───┘
                        │
          tshark shows cleartext FTP USER/PASS ─▶ SSH user shell
                                                       │
                             /usr/bin/python3.8 has cap_setuid+ep ─▶ uid=0
```

First, capture IDs increment predictably from `0` and lack any server-side ownership verification, letting any visitor step backward through earlier captures belonging to an administrator or automated service. Second, because someone wanted Flask to invoke packet capture directly without running the web worker as `root`, they applied `cap_setuid+ep` directly onto `/usr/bin/python3.8`—effectively handing `setuid(0)` to any local user who can launch Python. Even on internal networks, combining passive network recording with over-privileged language runtimes turns a minor broken-access-control bug into full host compromise.

---

## Triaging Cleartext Exposure Inside Packet Captures

Why treat `.pcap` files with the same sensitivity as credential vaults? Because `libpcap` records full link-layer frames—including unencrypted application-layer payloads such as FTP logins, HTTP `Authorization: Basic` headers, internal cookies, SNMP community strings, and legacy admin RPCs. Even a brief five-second capture catches background health checks, automated batch transfers, or an operator authenticating over an unencrypted management channel. During lab triage, `tshark` surfaces protocol distribution, cleartext auth sequences, and server response codes (`230 Login successful` vs `530 Login incorrect`) in seconds:

```bash
# Integrity hash and protocol hierarchy summary for a lab capture
sha256sum capture_0.pcap
tshark -r capture_0.pcap -q -z io,phs

# Filter for cleartext FTP credentials or HTTP Authorization headers
tshark -r capture_0.pcap \
  -Y "ftp.request.command == USER || ftp.request.command == PASS || http.authorization" \
  -T fields -e frame.number -e ip.src -e ip.dst -e ftp.request.command -e ftp.request.arg

# Reconstruct the full TCP stream once a sensitive frame is spotted
tshark -r capture_0.pcap -q -z follow,tcp,ascii,0
```

Sample output from inspecting an archived capture:

```text
14  192.168.196.1   192.168.196.16   USER    nathan
15  192.168.196.16  192.168.196.1
16  192.168.196.1   192.168.196.16   PASS    Buck3tH4TF0RM3!
```

Even without a zero-day or brute force, a single historical capture reveals reusable credentials—especially in environments where operators reuse passwords across FTP, SSH, and local sudo accounts. Notice also why `tcpdump` captures on loopback or primary interfaces are uniquely sensitive: management scripts, health probes, and legacy batch jobs often run on short timers right as a diagnostic capture is triggered.

---

## Closing Sequential IDOR and Cache Leaks in Flask

Replacing `0`, `1`, `2` with random UUIDs stops trivial enumeration, **but UUIDs alone are not authorization**. Sequential integer IDs also leak operational cadence (how many captures were taken and when), and if a UUID URL ever lands in proxy logs or browser history, anyone holding it could still download the file unless the route verifies ownership. Bind every capture to `session["user_id"]`, validate path canonicalization with `.resolve()`, disable intermediary caching (`Cache-Control: no-store, private`), and enforce short retention TTLs (`systemd-tmpfiles` or scheduled cleanup) so stale captures are purged automatically after triage:

```python
import uuid
from pathlib import Path
from flask import Flask, abort, make_response, send_from_directory, session

app = Flask(__name__)
CAPTURE_DIR = Path("/var/lib/netdiag/captures").resolve()

# Production should persist capture_id -> owner_user_id in a database table
CAPTURE_OWNERS: dict[str, str] = {}


def create_capture_id(user_id: str) -> str:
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

    response = make_response(send_from_directory(CAPTURE_DIR, filename, as_attachment=True))
    response.headers["Cache-Control"] = "no-store, private"
    return response
```

Watch out for a common edge case: authorizing `/download/<id>` while leaving `/data/<id>` or `/api/captures/<id>` unprotected. Every HTML view, JSON metadata endpoint, and raw file route must run through the exact same ownership check before touching disk.

---

## How `cap_setuid+ep` Turns Interpreters Into SUID Binaries

Linux capabilities split traditional root omnipotence into discrete kernel checks stored in file extended attributes (`security.capability`). When `getcap` prints `=ep`, the capability is both **Permitted (`p`)**—the process is allowed to hold it—and **Effective (`e`)**—it is active immediately upon `execve()`.

Granting `cap_setuid+ep` to `/usr/bin/python3.8` means any user able to execute Python can call `os.setuid(0)` before spawning `/bin/sh`, bypassing PAM, `sudo`, and password prompts completely while leaving zero `sudo` audit trail. The same structural risk applies whenever `cap_setgid`, `cap_dac_override`, `cap_dac_read_search`, or `cap_sys_admin` is assigned to a language runtime (`python`, `perl`, `ruby`, `node`) or text editor (`vim`, `nano`). During host audits, you can also check `/proc/self/status` (`CapEff`, `CapPrm`, `CapBnd`) or run `capsh --print` to confirm which capabilities are active inside a process tree.

Audit the entire filesystem with `getcap` and clear stray capabilities immediately:

```bash
# 1. Enumerate every file carrying Linux capabilities across the host
getcap -r / 2>/dev/null

# Example dangerous finding:
# /usr/bin/python3.8 cap_setuid,cap_net_bind_service=eip

# 2. Strip extended capability attributes from the Python binary
sudo setcap -r /usr/bin/python3.8

# 3. Confirm the capability attribute is gone
getcap /usr/bin/python3.8
```

---

## Production Hardening & Capability Drift Monitoring

If a diagnostic service legitimately needs packet capture, separate the web tier from the sniffer. Never give `python3` raw socket or UID capabilities; instead, delegate packet collection to `dumpcap` (owned by `root:pcap`, mode `0750`, carrying only `cap_net_raw,cap_net_admin=eip`) or run a dedicated capture worker under systemd with tight bounding sets and `NoNewPrivileges=yes`. Setting `NoNewPrivileges=yes` guarantees that even if a process or one of its children executes a SUID or file-capability binary later, the kernel refuses to grant elevated effective capabilities across `execve()`:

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

Finally, harden detection, retention, and transport hygiene across your fleet:

- **Retire cleartext protocols:** Replace FTP, Telnet, and unencrypted HTTP admin tools with SFTP/FTPS and TLS so passive network captures cannot expose plaintext credentials or session cookies.
- **Lock down capture directory permissions:** Store `.pcap` files in a `0700` directory owned by the dedicated capture user (`netdiag`), never inside a world-readable temp path, shared mount, or static web asset folder.
- **Monitor `setxattr` / `setcap` drift:** Add an `auditd` rule (`-a always,exit -F arch=b64 -S setxattr,lsetxattr,fsetxattr -k cap_change`) and run scheduled `getcap -r /` diff checks in configuration management to catch unexpected privilege changes on system interpreters or editors.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/re/sui.gif)
