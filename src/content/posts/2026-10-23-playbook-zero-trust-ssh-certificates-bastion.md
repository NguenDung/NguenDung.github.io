---
title: "Zero-Trust SSH Operations: Short-Lived SSH Certificates & Session Recording"
description: "Retiring static authorized_keys files in favor of CA-signed 8-hour SSH certs — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-10-06"
slug: "playbook-zero-trust-ssh-certificates-bastion"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "linux", "ssh", "cloud-security"]
featured: false
comments: true
readingTime: 6
---

Every ops team eventually runs into a dusty `~/.ssh/authorized_keys` line belonging to an engineer who left two years ago, sitting unnoticed on a staging jump box that still has route access into production. Meanwhile, SSH's default `TOFU` ("Trust On First Use") model trains everyone to hammer `yes` past host-key warnings whenever an autoscaled node replaces an IP.

Replacing static keys with an **OpenSSH Certificate Authority (CA)** issuing 8-hour user certificates—paired with signed host certificates and off-box session recording—solves key sprawl, revocation lag, and identity attribution in one clean change.

![Suisei Linux SSH](/assets/images/natas/suipad.gif)

---

## Inside OpenSSH Certificates (and Why Static Keys Rot)

In a static-key fleet, authorization state is scattered across thousands of local `authorized_keys` files. Revoking a compromised laptop means running configuration management everywhere and hoping no ephemeral host was missed.

OpenSSH certificates invert that trust model. On the wire, an `ssh-ed25519-cert-v01@openssh.com` certificate is a compact binary blob containing a 32-byte random nonce, the user's or host's public key, an integer `serial`, a `type` (`1` for user, `2` for host), a `key id` string, packed `valid principals`, two uint64 UNIX timestamps (`valid after` and `valid before`), `critical options`, `extensions`, and the CA's signature over the entire payload.

Because the CA signature binds all of those fields together, target servers need zero network connectivity to your identity provider at login time. Every target host trusts a single **User CA public key** (`TrustedUserCAKeys`), and every client workstation trusts a single **Host CA public key** (`@cert-authority` in `known_hosts`). When an engineer passes OIDC + MFA checks, an internal CA (such as `step-ca`, HashiCorp Vault, or Teleport) mints an 8-hour ephemeral certificate containing:

- **Serial & Key ID (`-z`, `-I`):** An integer serial for revocation/auditing and a string identity (`alice@corp.internal:okta-sub-9921`) written straight into `sshd` logs.
- **Valid Principals (`-n`):** Comma-separated OS usernames or abstract role names (`deploy,prod-ro`) the certificate is permitted to claim.
- **Validity Window (`-V`):** Explicit `valid_after` and `valid_before` uint64 UNIX timestamps (`+8h`), checked locally against the server's clock without external CA callbacks.
- **Critical Options vs. Extensions (`-O`):** OpenSSH rejects a certificate if `sshd` does not understand a **critical option** (such as `force-command` or `source-address`), whereas unknown **extensions** (`permit-pty`, `permit-port-forwarding`, `permit-agent-forwarding`) are ignored while known ones govern session capabilities. That distinction matters when upgrading OpenSSH versions or enforcing source-IP locks: `source-address` is a critical option, so an older daemon that doesn't recognize it fails closed rather than letting the connection through.

```text
  Workstation (Hardware Key)       OIDC + MFA -> Internal SSH CA
           │                                    │
           └───────[ 8h User Cert + Key ID ]────┘
                            │
                            ▼
             Bastion (ProxyJump + tlog-rec-session)
                 │ Verify User CA + Principals
                 │ Log serial/ID -> Off-box SIEM
                 ▼
             Target Host (TrustedUserCAKeys + HostCertificate)
```

---

## Provisioning Separate User and Host CAs

Never share one CA keypair between user authentication and host verification; if a host-signing pipeline is ever compromised, it must never be able to mint user login certificates.

In a lab or bootstrap environment, generate two separate Ed25519 CA keypairs (in production, back these inside Vault, AWS KMS, or an HSM), then mint an 8-hour scoped user certificate and a host certificate:

```bash
# 1. Generate separate Ed25519 CA keypairs
ssh-keygen -t ed25519 -f /etc/ssh-ca/user_ca -C "fleet-user-ca"
ssh-keygen -t ed25519 -f /etc/ssh-ca/host_ca -C "fleet-host-ca"

# 2. Sign a user's ephemeral key for 8 hours, stripping all default extensions first
ssh-keygen -s /etc/ssh-ca/user_ca \
  -I "alice@corp.internal:okta-sub-9921" \
  -n "deploy,prod-ro" \
  -V +8h \
  -z 4012 \
  -O clear \
  -O permit-pty \
  -O source-address=198.51.100.0/24 \
  ~/.ssh/id_ed25519_ephemeral.pub

# 3. Sign a target host key so clients never face blind TOFU prompts
ssh-keygen -s /etc/ssh-ca/host_ca \
  -I "web-01.prod.internal" \
  -h \
  -n "web-01.prod.internal,10.20.4.15" \
  -V +90d \
  /etc/ssh/ssh_host_ed25519_key.pub

# 4. Inspect parsed certificate fields, timestamps, critical options, and extensions
ssh-keygen -Lf ~/.ssh/id_ed25519_ephemeral-cert.pub
```

Passing `-O clear` is easy to overlook and critical in practice: by default, `ssh-keygen -s` enables `permit-X11-forwarding`, `permit-agent-forwarding`, `permit-port-forwarding`, `permit-pty`, and `permit-user-rc`. Clearing them first and opting back into `permit-pty` guarantees your 8-hour shell cert cannot quietly double as an arbitrary TCP tunnel.

---

## Hardening `sshd`, Principals, and Bastion Forwarding

Four subtle configuration mistakes routinely undermine SSH CA deployments:

1. **Leaving `AuthorizedKeysFile` enabled:** If `sshd` still checks `~/.ssh/authorized_keys`, legacy static keys silently bypass your CA expiration and MFA checks. Set `AuthorizedKeysFile none`.
2. **Minting `*` or shared `root` principals:** Signing certificates with generic principals lets staging credentials open production shells. Map abstract role principals (`prod-web-ro`) to local OS accounts via `AuthorizedPrincipalsFile /etc/ssh/auth_principals/%u`, or use `AuthorizedPrincipalsCommand` when principals are generated dynamically per host group or environment tag. Also enforce `AuthenticationMethods publickey` and a tight `MaxAuthTries` so `sshd` never falls back to password or keyboard-interactive prompts.
3. **Enabling `ForwardAgent yes` onto bastions:** Agent forwarding exposes your workstation's `SSH_AUTH_SOCK` Unix socket on the jump host; anyone with `root` on that bastion can issue signing requests back through the socket while you are connected—effectively borrowing your YubiKey or resident key to pivot into other servers. Always use **`ProxyJump`** (`ssh -J`), which asks the bastion only to open a raw TCP forward (`ssh -W`) to the target port so the end-to-end SSH handshake, host verification, and agent authentication happen strictly between your laptop and the final host.
4. **Skipping Host Certificates:** Without `HostCertificate` and `@cert-authority *.prod.internal <host_ca_pubkey>` in client `known_hosts`, engineers remain exposed to active MitM attacks during server rebuilds.

Drop this configuration into `/etc/ssh/sshd_config.d/90-zerotrust-ca.conf` on target nodes:

```ini
Protocol 2
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AuthenticationMethods publickey

# Retire static authorized_keys lookups completely
AuthorizedKeysFile none

# Trust User CA, enforce per-account principals, and present signed Host Cert
TrustedUserCAKeys /etc/ssh/user_ca.pub
AuthorizedPrincipalsFile /etc/ssh/auth_principals/%u
HostCertificate /etc/ssh/ssh_host_ed25519_key-cert.pub
RevokedKeys /etc/ssh/revoked_keys

AllowAgentForwarding no
AllowTcpForwarding no
X11Forwarding no
LogLevel VERBOSE
```

And enforce `ProxyJump` with `ForwardAgent no` on engineer workstations:

```ini
# ~/.ssh/config
Host bastion.prod.internal
  User deploy
  IdentitiesOnly yes
  IdentityFile ~/.ssh/id_ed25519_ephemeral
  ForwardAgent no

Host *.prod.internal !bastion.prod.internal
  ProxyJump bastion.prod.internal
  User deploy
  ForwardAgent no
```

---

## Revocation, Audit Telemetry, and Session Recording

Short 8-hour TTLs handle normal offboarding automatically, yet incident response still needs immediate mid-TTL revocation when an endpoint is compromised. OpenSSH supports Key Revocation Lists (`KRL`) updated with `ssh-keygen -k`, letting you revoke by certificate serial number without waiting for expiration:

```bash
# Revoke certificate serial 4012 immediately in a KRL distributed via configuration management
ssh-keygen -k -f /etc/ssh/revoked_keys -u -s /etc/ssh/user_ca.pub -z 4012

# Verify effective running sshd configuration after reload
sshd -T | grep -E "authorizedkeysfile|trustedusercakeys|allowagentforwarding|revokedkeys"
```

With `LogLevel VERBOSE`, `sshd` writes the certificate Key ID, serial number, and CA fingerprint to `systemd-journald`, tying an OS session directly back to the SSO identity that minted the cert:

```text
2026-10-06T09:14:22Z bastion-01 sshd[18421]: Accepted publickey for deploy from 198.51.100.44 port 51902 ssh2: ED25519-CERT SHA256:k9xQ... ID alice@corp.internal:okta-sub-9921 (serial 4012) CA ED25519 SHA256:7mLp...
```

For full interactive shell replay on bastion hosts, wrap interactive shells with **`tlog-rec-session`** (configured via `ForceCommand /usr/bin/tlog-rec-session` or user login shell) or eBPF-based syscall auditing. Under the hood, `tlog` interposes a pseudoterminal (`PTY`), chunks terminal output (and optionally input, though teams typically disable input logging so pasted passwords or tokens aren't captured in clear text) into timed JSON messages, and emits them to `systemd-journald` or syslog. Streaming those logs asynchronously to append-only off-box storage ensures an attacker who escalates to `root` on a bastion cannot wipe their own session recording locally.

---

## Production Rollout Guardrails

- **Keep an emergency break-glass path:** Store one offline hardware-backed break-glass key or isolated serial-console path before setting `AuthorizedKeysFile none` across the fleet, and trigger high-priority paging whenever it is used.
- **Sync host clocks with Chrony/NTP:** Because SSH certificate validity relies purely on local server time (`valid_after` / `valid_before`), unmonitored clock skew either locks out legitimate engineers or quietly stretches expired certificate lifetimes.
- **Automate `@cert-authority` distribution:** Push the Host CA public key to client `known_hosts` via MDM/Ansible so TOFU prompts disappear cleanly—any unexpected host-key mismatch warning then becomes a real tampering signal rather than background noise.
- **Monitor CA issuance and KRL sync:** Alert on unusual certificate TTLs, out-of-hours minting, or unexpected `prod` principal requests at the CA itself, and verify that `/etc/ssh/revoked_keys` propagates across bastions within minutes during incident response.

---

## Thanks for reading!

Until next time — **Otsumachi!! 💙☄️✨**

![Wah](/assets/images/binary/sui.gif)
