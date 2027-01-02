---
title: "TryHackMe — Wreath: Understanding Multi-Hop Pivoting & Internal Firewalls"
description: "Implementing east-west microsegmentation to block lateral SSH/SOCKS pivoting — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-09-30"
slug: "thm-wreath-network-pivoting-and-egress-controls"
category: "Linux"
series: "tryhackme"
seriesOrder: 23
difficulty: "Advanced"
tags: ["tryhackme", "networking", "red-team", "blue-team"]
officialUrl: "https://tryhackme.com/p/LiliaKawaii"
featured: false
comments: true
readingTime: 6
---

Most single-box security labs end at a root shell. Real incident responders know that initial perimeter access is usually just step one: the moment an attacker lands on a dual-homed Linux host with unrestricted outbound routing, that server quietly becomes a userland router into internal subnets that were never meant to be reachable from the internet. **TryHackMe — Wreath** models that exact three-tier jump chain, making it an ideal blueprint for understanding how multi-hop pivoting works in TCP/userland and why east-west egress filtering stops it cold.

![Suisei Intro](/assets/images/wsl/hi.gif)

---

## The Dual-Homed Pivot Chain in Wreath

Wreath separates three machines across perimeter and internal segments, yet leaves implicit trust between the DMZ host and internal services:

```text
[External Client]
       |  (Webmin 10000/tcp - Perimeter Exposure)
       v
+---------------------------------------------------+
| Prod-Web (CentOS, 10.200.x.200)  [eth0 <-> eth1]  |  <-- Dual-homed pivot node
| Userland SOCKS5 / Chisel / SSH multiplexes flows  |
+---------------------------------------------------+
       |  (Unrestricted East-West Egress)
       +----------------------------+
       v                            v
[Git-Server (CentOS)]       [Dev-Workstation (Win)]
   10.200.x.150                 10.200.x.100
 (GitStack 80/tcp)        (Internal Host Firewall)
```

The architectural mistake isn't just an exposed Webmin interface on **Prod-Web**; it is that **Prod-Web** sits on a perimeter segment while retaining unfiltered outbound routing into `10.200.x.0/24`, and internal hosts accept connections from `10.200.x.200` on ports they have no business receiving from a web server.

---

## Userland Tunneling Mechanics: SSH, `sshuttle`, and HTTP Relays

Attackers rarely need kernel routing privileges or `CAP_NET_ADMIN` to cross subnets. Any userland process capable of opening outbound TCP sockets on the compromised host can act as a proxy. Understanding the exact mechanics of the three common patterns reveals why naive defenses miss them:

```bash
# 1. Dynamic SOCKS5 proxy via OpenSSH (multiplexes target TCP over SSH direct-tcpip channels)
ssh -N -D 127.0.0.1:1080 svc-deploy@10.200.x.200

# 2. Chaining a second hop through the first bastion via ProxyJump
ssh -N -J svc-deploy@10.200.x.200 -D 127.0.0.1:1081 gitops@10.200.x.150

# 3. Transparent subnet forwarding without remote root (sshuttle)
sshuttle -r svc-deploy@10.200.x.200 10.200.x.0/24 --ssh-cmd "ssh -i ~/.ssh/lab_key"
```

Under the hood, `ssh -D` binds a local SOCKS5 listener on the operator's machine; every proxied request travels encrypted inside the single SSH session as a `direct-tcpip` channel open request, and `sshd` on **Prod-Web** calls `connect()` toward `10.200.x.150:80`. Note a subtle client-side detail here: using `socks5://` instead of `socks5h://` (or omitting `proxy_dns` in `proxychains`) resolves internal hostnames on the *operator's* DNS server rather than forwarding name resolution through the pivot host—leaking internal domain queries or failing outright on split-horizon DNS. `sshuttle` goes a step further: it intercepts local traffic via `iptables`/`nftables` `REDIRECT` rules on the client, sends framed payloads over stdin/stdout to a small Python assembler executed remotely over SSH, and avoids needing a `tun` device or root privileges on the pivot host entirely.

Crucially, there is an edge case that trips up teams who harden SSH alone: **reverse HTTP/WebSocket relays** (such as `chisel` or custom SOCKS agents) run completely inside an outbound HTTPS or WebSocket stream initiated from the compromised box (`10.200.x.200` -> external listener). Because the pivot host initiates the control channel outbound, inbound perimeter firewall rules never fire, and disabling `AllowTcpForwarding` in `sshd_config` does nothing to stop an unprivileged binary in `/tmp` from multiplexing internal TCP over port `443` outbound. Even `ssh -R` (which requests `tcpip-forward` from the external server) behaves identically when outbound SSH (`22/tcp`) is left open from the DMZ.

---

## Observing Pivot Footprints in Kernel Sockets & Logs

Whether a tunnel runs through `sshd` or a standalone relay binary, the Linux kernel on the pivot host still owns every TCP socket opened toward internal targets. Inspecting live socket states with `ss` alongside `/proc` process ownership and `auditd` logs exposes active pivoting immediately:

```bash
$ ss -tpn state established '( dport != :22 and sport != :22 )'
Recv-Q Send-Q Local Address:Port   Peer Address:Port   Process
0      0      10.200.x.200:48122   10.200.x.150:80     users:(("sshd",pid=4182,fd=9))
0      0      10.200.x.200:51904   10.200.x.100:3389   users:(("chisel",pid=4299,fd=7))
```

Both rows tell a concrete story:
- `sshd` (`pid=4182`) holding an outbound `ESTABLISHED` socket to internal HTTP (`80/tcp`) is abnormal unless that host is explicitly an authorized jump bastion.
- A non-packaged binary (`chisel`, `pid=4299`) initiating RDP (`3389/tcp`) toward a developer workstation from a DMZ Linux web node is an unambiguous lateral-movement signal.
- Watch also for rapid `SYN-SENT` bursts across sequential ports (`445`, `3389`, `5985`, `8080`) on `/24` ranges—port scans routed through a SOCKS5 proxy produce dozens of short-lived sockets owned by a single `sshd` or relay PID, which is trivial to distinguish from a web application's steady connection pool to one database host.

Correlating `ss` findings with `/proc/4299/exe` (often pointing to a deleted binary or `/dev/shm`), `journalctl -u sshd`, and `auditd` `SYSCALL=connect` events lets responders trace the exact user session or exploited worker PID that staged the tunnel. On hosts running systemd, checking `systemctl status <pid>` also immediately flags whether the socket belongs to a service unit (`httpd.service`) or an interactive user slice (`user-1000.slice`).

---

## Enforcing East-West Microsegmentation & SSH Hardening

Blocking pivots reliably requires pairing **SSH daemon restrictions** with **default-deny egress filtering**—and enforcing ingress allowlists on the internal hosts themselves so a local root compromise on the DMZ box cannot simply flush host firewall rules.

First, lock down OpenSSH via `/etc/ssh/sshd_config.d/99-pivot-hardening.conf` on every server that is not a dedicated bastion:

```ini
# Disable TCP, Unix socket, and tun/tap forwarding on non-bastion nodes
AllowTcpForwarding no
AllowStreamLocalForwarding no
GatewayPorts no
PermitTunnel no
X11Forwarding no
PermitRootLogin no
PasswordAuthentication no
```

Second, apply a default-deny `output` chain in `nftables` on the DMZ web host so the kernel permits only the exact backend dependencies the web tier genuinely needs:

```nft
table inet dmz_filter {
    chain output {
        type filter hook output priority 0; policy drop;

        ct state established,related accept
        oifname "lo" accept

        # Allow explicit internal DNS resolver and required backend TLS API only
        ip daddr 10.200.x.10 udp dport 53 accept
        ip daddr 10.200.x.150 tcp dport 443 accept

        # Rate-limit logs before dropping unexpected east-west or internet egress
        limit rate 10/minute log prefix "DMZ_EGRESS_DROP: " flags all
        drop
    }
}
```

Three real-world `nftables` subtleties matter when rolling this out:
1. **Loopback & stateful return traffic:** Omitting `oifname "lo" accept` or `ct state established,related accept` immediately breaks local PHP-FPM/Redis sockets and inbound HTTP responses.
2. **Restricting DNS by destination IP:** Allowing `udp dport 53 accept` without `ip daddr <internal_resolver>` leaves an open DNS-tunneling channel to external nameservers.
3. **Output hook vs. forward hook & root bypass:** Because userland tunnels call `connect()` locally from `sshd` or `chisel`, packets traverse the `output` hook rather than `forward`—so setting `net.ipv4.ip_forward=0` alone does not block userland pivoting, though you should still disable `ip_forward` on non-router hosts and pair `output` filtering with a `forward` drop policy. Furthermore, if an attacker escalates to `root` on **Prod-Web**, they can run `nft flush ruleset`. Enforce the same east-west policy at the hypervisor/VPC security group layer *and* on internal endpoints (for example, Windows Defender Firewall rules on **Dev-Workstation** dropping `3389/tcp`, `445/tcp`, and `5985/tcp` from the DMZ subnet).

```powershell
# Internal host defense-in-depth: restrict WinRM/RDP on Dev-Workstation to jump bastion IP only
New-NetFirewallRule -DisplayName "Restrict-RDP-BastionOnly" -Direction Inbound `
  -Protocol TCP -LocalPort 3389 -RemoteAddress 10.200.x.250 -Action Allow
```

---

## Blue-Team Hardening & Detection Summary

- **Disable forwarding outside bastions:** Audit `sshd -T | grep -E 'allowtcpforwarding|permittunnel'` across Linux fleets; ensure `no` on application and DMZ nodes.
- **Default-deny DMZ egress:** Block outbound SMB (`445`), RDP (`3389`), WinRM (`5985/5986`), and unapproved external `443` egress at both host (`nftables`) and network/VPC boundaries.
- **Monitor east-west anomalies:** Alert on `DMZ_EGRESS_DROP` log bursts, `sshd` or web-worker processes calling `connect()` to RFC1918 subnets, and binaries executing from `/tmp` or `/dev/shm`.
- **Eliminate exposed admin panels:** Never leave management services like Webmin (`10000/tcp`) or unpatched internal Git servers (`GitStack`) reachable without VPN/bastion isolation.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/krypton/sui.gif)
