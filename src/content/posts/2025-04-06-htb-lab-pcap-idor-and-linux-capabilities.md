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
readingTime: 6
---

Two engineering shortcuts often live right next to each other inside internal network-diagnostics portals: an auto-incrementing `/download/<id>` endpoint with no ownership check, and `setcap cap_setuid+eip` pasted onto `/usr/bin/python3` because someone hit a socket-bind error while launching the Flask app. Each flaw looks minor on its own; chained together, they turn a packet-capture utility into unauthenticated remote `root`.

![Suisei Book](/assets/images/homelab/Suiw.gif)

---

## The Two-Stage Failure Chain

In the classic Hack The Box Cap workflow, an internal web dashboard lets operators trigger short `tcpdump` snapshots and download `.pcap` artifacts. When the backend keys captures by sequential integers (`/download/1`, `/download/2`) without verifying who owns each record, requesting `/download/0` pulls an earlier session capture off disk. Once cleartext FTP or HTTP Basic credentials inside that capture grant an SSH shell, an overly broad POSIX capability on the system Python binary elevates that shell directly to `UID 0`.

```text
[Stage 1: AppSec]  GET /download/0 (no @login_required / owner check)
                         │
                         ▼  Exposes capture-0.pcap containing FTP USER/PASS
[Stage 2: Network] ssh nathan@host (password reused across FTP & SSH)
                         │
                         ▼  /usr/bin/python3 carries cap_setuid+eip
[Stage 3: Kernel]  python3 -c 'import os; os.setuid(0); ...' --> euid=0 (root)
```

---

## Why Packet Captures Are Credential Stores

Even a five-second capture taken while debugging a routing hiccup records whatever traversed the interface in plaintext—including FTP `USER`/`PASS` commands, HTTP `Authorization: Basic` headers, session cookies, and unencrypted LDAP binds. Inspecting a lab capture with `tshark` demonstrates how little traffic is needed to leak reusable secrets:

```bash
$ tshark -r capture-0.pcap \
  -Y "ftp.request.command == USER || ftp.request.command == PASS || http.authorization" \
  -T fields -e frame.number -e ip.src -e ip.dst -e ftp.request.command -e ftp.request.arg
14  192.168.196.1   192.168.196.16  USER    nathan
16  192.168.196.1   192.168.196.16  PASS    Buck3tH4TF0RM3!
```

Treating diagnostic `.pcap` exports as low-sensitivity telemetry is the first mistake; because `libpcap` reads raw Ethernet frames below the application layer, every capture inherits the sensitivity of the highest-privilege cleartext protocol on that interface—whether FTP, Telnet, unencrypted LDAP binds, SNMPv1/v2c community strings, or NTLMv2 handshakes. Retiring FTP and Telnet in favor of SFTP and TLS 1.3 eliminates the cleartext payload altogether. When packet captures are genuinely required for network troubleshooting, capture with a tight BPF filter, truncate frame payloads via `tcpdump -s 96` when only L3/L4 headers are needed, and auto-expire historic `.pcap` artifacts on a short cron/systemd-tmpfiles retention schedule.

---

## Stopping Sequential IDORs and Path Traversal in Flask

Insecure Direct Object Reference (**IDOR** / Broken Object Level Authorization) occurs whenever a handler resolves a client-supplied identifier directly to a database row or file without checking **authorization** (`does current_user own this capture?`). Switching `<int:id>` to `<uuid:capture_id>` stops trivial `0..N` enumeration, yet UUIDs alone are obscurity—not access control—if capture links ever leak through browser history, proxy logs, or support tickets. Furthermore, returning `404` consistently for both missing records and unauthorized tenants avoids leaking whether a given capture UUID exists on the server.

A hardened Flask download route enforces three independent layers: authentication, server-side ownership checks, and canonical filesystem confinement:

```python
import uuid
from pathlib import Path
from flask import Flask, abort, send_file
from flask_login import current_user, login_required

app = Flask(__name__)
CAPTURE_DIR = Path("/var/lib/netdiag/captures").resolve()

@app.get("/api/captures/<uuid:capture_id>/download")
@login_required
def download_capture(capture_id: uuid.UUID):
    record = db.get_capture_by_uuid(str(capture_id))
    if record is None:
        abort(404)

    # Server-side object-level authorization check
    if record.owner_id != current_user.id and not current_user.is_admin:
        abort(403)

    # Canonicalize before opening to block '../' or symlink escape
    target = (CAPTURE_DIR / record.filename).resolve()
    if not target.is_relative_to(CAPTURE_DIR) or not target.is_file():
        abort(404)

    return send_file(target, as_attachment=True, download_name=f"{capture_id}.pcap")
```

Notice `Path.resolve()` paired with `is_relative_to(CAPTURE_DIR)`. Relying on raw `os.path.join(CAPTURE_DIR, record.filename)` is a classic Python pitfall if `record.filename` ever contains a leading `/` (which silently discards `CAPTURE_DIR` completely in `os.path.join`) or a symlink pointing outside the capture directory. String-stripping `../` is equally brittle because nested sequences (`....//`) or URL-encoded segments survive naive replacements, whereas resolving symlinks and checking directory containment after canonicalization closes the traversal path definitively.

---

## Kernel Mechanics of `cap_setuid` vs Scoped `systemd` Capabilities

Linux POSIX capabilities divide root's privileges into discrete flags (`CAP_NET_BIND_SERVICE`, `CAP_NET_RAW`, `CAP_SETUID`, etc.) tracked inside each process's kernel `struct cred` and exposed as five hex bitmasks in `/proc/<pid>/status`: **Inheritable (`CapInh`)**, **Permitted (`CapPrm`)**, **Effective (`CapEff`)**, **Bounding (`CapBnd`)**, and **Ambient (`CapAmb`)**.

When a user executes a binary carrying file capabilities (`setcap`), the kernel's `execve()` path computes the new process's permitted capabilities as:

```text
P'(permitted) = (P(inheritable) & F(inheritable))
              | (F(permitted)   & P(bounding))
              | P'(ambient)
```

Notice what happens when `cap_setuid+eip` is attached directly to `/usr/bin/python3.11`: the file's permitted and effective bits (`F(permitted)`, `F(effective)`) elevate any calling shell's new `P'(permitted)` and `P'(effective)` sets on `execve()`, regardless of who ran `python3.11`. That makes `/usr/bin/python3.11` **functionally equivalent to an SUID-root binary** for every local user on the host—anyone can call `os.setuid(0)` (or `ctypes` `setuid(0)`) and spawn `/bin/sh` as `root`. Worse, attaching file capabilities to a shared language runtime exposes every unrelated user and cron task on the box, and `P'(ambient)` does not even apply cleanly once a binary carries file capabilities or SUID bits. Even `CAP_DAC_READ_SEARCH` or `CAP_DAC_OVERRIDE` on an interpreter creates a similar hazard by allowing arbitrary `/etc/shadow` or SSH key reads without triggering `setuid` transitions.

To enforce least privilege cleanly in production, monitor capability changes via `auditd` (`setxattr` syscalls) alongside regular `getcap` sweeps, and verify every service unit drops `CAP_SETUID` explicitly. Also remember that Linux namespaces inside containers inherit a bounded capability mask from the container runtime—explicitly dropping `ALL` and adding back only the exact capability needed keeps privilege boundaries intact even if an application bug occurs.

Audit the entire filesystem for unexpected file capabilities, and strip dangerous grants immediately:

```bash
# Scan host for binaries carrying POSIX file capabilities
$ getcap -r / 2>/dev/null
/usr/bin/ping = cap_net_raw+ep
/usr/bin/python3.11 = cap_setuid,cap_net_bind_service+eip

# Remove capabilities from the interpreter binary
$ sudo setcap -r /usr/bin/python3.11
$ getcap /usr/bin/python3.11
```

If `netdiag` genuinely needs low-port binding (`CAP_NET_BIND_SERVICE`) or packet sniffing (`CAP_NET_RAW`), isolate those two capabilities strictly inside its dedicated `systemd` service unit using `AmbientCapabilities` instead of modifying the shared Python binary. Even then, keep `CAP_NET_RAW` tightly scoped (or terminate TLS at Nginx on `443` and proxy to an unprivileged port like `8080` so Python needs zero network capabilities at all), because `CAP_NET_RAW` lets a compromised service sniff local loopback or host interface traffic:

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

Verify the running process's live capability masks right from `/proc` and decode the hex bitmask with `capsh`:

```bash
grep -E '^(Uid|Gid|NoNewPrivs|Cap(Inh|Prm|Eff|Bnd|Amb))' /proc/$(pgrep -f netdiag.server)/status
capsh --decode=0000000000002400
# Expected: cap_net_bind_service (bit 10) + cap_net_raw (bit 13), with cap_setuid absent
```

---

## Defense-in-Depth Summary

- **Enforce object-level authorization:** Gate capture exports behind `@login_required`, `owner_id` verification, unguessable UUIDs, and short TTL cleanup jobs so `.pcap` files do not sit indefinitely on disk.
- **Eliminate cleartext management protocols:** Replace FTP, Telnet, and plain HTTP admin panels with SFTP, SSH key authentication, and TLS 1.3.
- **Keep interpreters capability-free:** Block `cap_setuid`, `cap_dac_override`, and `cap_sys_admin` on shells and language runtimes via automated CI/host checks, granting only minimal `AmbientCapabilities` inside `systemd` units with `NoNewPrivileges=yes`.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
