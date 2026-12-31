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
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ **TryHackMe — Wreath** moves beyond single-box CTFs into a realistic multi-subnet environment. When an internet-facing Linux host gets compromised, the real damage happens next: attackers turn that dual-homed machine into a SOCKS5 or SSH jump point to probe internal Git servers and Windows workstations that were never meant to face the outside world.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## Multi-Subnet Topology & Pivot Chain

Wreath models a three-tier topology where only the first machine is directly reachable from the external network, while internal services trust traffic arriving from the DMZ host:

```text
[External Lab Client]
         |
         v  (Webmin 10000/tcp - DMZ Exposure)
[Prod-Web (CentOS)]  10.200.x.200  <-- Dual-homed pivot host
         |
         +---> [Git-Server (CentOS)]  10.200.x.150  (GitStack 80/tcp)
                    |
                    +---> [Dev-Workstation (Win)]  10.200.x.100  (Internal Firewall)
```

Notice the architectural flaw: **Prod-Web** sits in a perimeter role yet has unrestricted east-west routing to internal hosts, and internal hosts lack host-based firewall rules rejecting unexpected source ports or protocols from **Prod-Web**.

---

## Mechanics of SSH & SOCKS5 Tunneling Across Hops

In multi-hop labs, defenders need to understand how operators route tools across isolated subnets without installing heavy agents. Standard OpenSSH provides dynamic SOCKS5 port forwarding (`-D`), local port forwarding (`-L`), and multi-hop chaining (`-J` / `ProxyJump`):

```bash
# Lab example: forward local SOCKS5 (127.0.0.1:1080) through DMZ jump host
ssh -N -D 127.0.0.1:1080 svc-deploy@10.200.x.200

# Chaining a second hop through the first bastion using ProxyJump
ssh -N -J svc-deploy@10.200.x.200 -D 127.0.0.1:1081 gitops@10.200.x.150

# Transparent subnet routing over SSH (sshuttle) in an authorized lab
sshuttle -r svc-deploy@10.200.x.200 10.200.x.0/24 --ssh-cmd "ssh -i ~/.ssh/lab_key"
```

When SSH forwarding is permitted on a Linux server, any compromised account with shell access can proxy TCP connections—including SMB, WinRM, or internal HTTP APIs—straight across network boundaries.

---

## Observing Lateral Tunneling Artifacts on Linux Hosts

On a compromised pivot host, tunneling leaves clear footprints in kernel socket tables and SSH daemon logs. Blue teams inspecting a suspected DMZ Linux node can check active outbound states (`ss`) and SSH session logs (`journalctl`):

```bash
$ ss -tpn state established '( dport != :22 and sport != :22 )'
Recv-Q Send-Q Local Address:Port   Peer Address:Port   Process
0      0      10.200.x.200:48122   10.200.x.150:80     users:(("sshd",pid=4182,fd=9))
0      0      10.200.x.200:51904   10.200.x.100:3389   users:(("chisel",pid=4299,fd=7))
```

Look closely at those two lines: `sshd` initiating outbound TCP connections to internal HTTP (`80`) and an unexpected user binary (`chisel`) opening RDP (`3389`) toward a workstation are textbook indicators of active pivoting. Correlating `ss` output with `/var/log/secure` or `auditd` `execve` logs lets responders pinpoint the exact SSH session or compromised web worker PID that launched the tunnel.

---

## East-West Microsegmentation with nftables & SSH Hardening

To prevent a breached DMZ host from acting as a springboard, pair **SSH forwarding restrictions** with **default-deny egress and east-west `nftables` rules**. First, lock down OpenSSH via a drop-in file (`/etc/ssh/sshd_config.d/99-pivot-hardening.conf`):

```ini
# Disable port forwarding, tunneling, and X11 on non-bastion servers
AllowTcpForwarding no
AllowStreamLocalForwarding no
GatewayPorts no
PermitTunnel no
X11Forwarding no
PermitRootLogin no
PasswordAuthentication no
```

Next, enforce host-level `nftables` egress rules on the DMZ web node so it can only initiate connections to the exact internal service ports it genuinely requires (for example, database or DNS), dropping lateral scans to internal workstations:

```nft
table inet dmz_filter {
    chain output {
        type filter hook output priority 0; policy drop;

        ct state established,related accept
        oif "lo" accept

        # Allow DNS and explicit internal backend API only
        ip daddr 10.200.x.10 udp dport 53 accept
        ip daddr 10.200.x.150 tcp dport 443 accept

        # Log and drop unexpected east-west or internet egress attempts
        log prefix "DMZ_EGRESS_DROP: " flags all drop
    }
}
```

---

## Blue-Team Egress Checklist

- **Restrict SSH forwarding by default:** Set `AllowTcpForwarding no` and `PermitTunnel no` on every Linux server that is not a dedicated bastion.
- **Default-deny DMZ egress:** Block outbound SMB (`445`), RDP (`3389`), WinRM (`5985/5986`), and unapproved HTTP/S from perimeter hosts using `nftables` or `firewalld` rich rules.
- **Alert on anomalous socket owners:** Trigger SIEM alerts whenever `sshd`, `httpd`, or `/tmp/*` binaries open outbound TCP sessions toward internal RFC1918 subnets.
- **Patch management interfaces:** Never expose tools like Webmin (`10000/tcp`) or unpatched Git servers (`GitStack`) to untrusted segments.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
