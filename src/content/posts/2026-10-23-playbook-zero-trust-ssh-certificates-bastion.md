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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Managing fleets with static `~/.ssh/authorized_keys` files is one of those legacy habits that silently accumulates risk: keys never expire, offboarding misses forgotten hosts, and `TOFU` ("Trust On First Use") prompts train engineers to blindly type `yes` on host key warnings. Switching to an **OpenSSH Certificate Authority (CA)** with short-lived 8-hour user certificates and structured session recording eliminates key sprawl in one architectural leap.

![Suisei Linux SSH](/assets/images/natas/suipad.gif)

---

## Architecture & Threat Model: Why Static Keys Fail

In a traditional SSH setup, every server stores a list of public keys, and every engineer holds a long-lived private key valid indefinitely. If a laptop is stolen or a contractor leaves, revoking access requires touching every host—or hoping configuration management runs before an attacker pivots.

With **SSH Certificates**, fleet servers trust only one public **User CA key** (`TrustedUserCAKeys`), and engineers trust only one **Host CA key** (`@cert-authority` in `known_hosts`). When an engineer authenticates via OIDC/SSO to an internal CA (such as `step-ca`, HashiCorp Vault, or Teleport), the CA mints an ephemeral certificate bound to:

- Specific **principals** (e.g., `ops-ro` or `ubuntu`)
- A strict **validity window** (`+8h`)
- Explicit **extensions** (such as disabling `permit-port-forwarding` or `permit-X11-forwarding` for break-glass roles)

Once the 8-hour window expires, the certificate becomes cryptographically useless across the entire fleet without touching a single server.

---

## Common CA & Bastion Failure Modes

1. **Leaving `authorized_keys` enabled alongside CA auth:** If `AuthorizedKeysFile` remains active, legacy static keys bypass your CA expiration and SSO MFA controls completely.
2. **Overly permissive principals (`*` or shared `root`):** Signing certificates with broad principals lets a staging engineer authenticate into production bastions unless principals are scoped per environment (`prod-web-ro`, `staging-admin`).
3. **Unrestricted SSH agent forwarding (`ForwardAgent yes`):** Forwarding an agent onto a compromised bastion exposes loaded keys or certificates to anyone with root on that jump host. Always prefer `ProxyJump` (`ssh -J`) so private keys never leave the local workstation.
4. **Unsigned host keys:** Failing to issue SSH **Host Certificates** keeps engineers vulnerable to adversary-in-the-middle interception during instance replacement.

---

## Concrete Reference Implementation: OpenSSH CA & `sshd` Hardening

Below is the exact OpenSSH mechanics for generating separate Ed25519 User and Host CAs, minting an 8-hour scoped user certificate, and inspecting the resulting extensions in a lab:

```bash
# 1. Generate separate Ed25519 CA keypairs (store securely in KMS/HSM/Vault in prod)
ssh-keygen -t ed25519 -f /etc/ssh-ca/user_ca -C "fleet-user-ca"
ssh-keygen -t ed25519 -f /etc/ssh-ca/host_ca -C "fleet-host-ca"

# 2. Sign a user's ephemeral public key for 8 hours with restricted extensions
ssh-keygen -s /etc/ssh-ca/user_ca \
  -I "alice@corp.internal:okta-sub-9921" \
  -n "deploy,prod-ro" \
  -V +8h \
  -z 4012 \
  -O clear \
  -O permit-pty \
  ~/.ssh/id_ed25519_ephemeral.pub

# 3. Inspect the signed certificate metadata and active extensions
ssh-keygen -Lf ~/.ssh/id_ed25519_ephemeral-cert.pub
```

Inspecting the certificate confirms `-O clear` stripped default capabilities like port forwarding and agent forwarding, leaving only `permit-pty` active for `8h`. On target Linux servers, pair `TrustedUserCAKeys` with strict `sshd_config` defaults:

```ini
# /etc/ssh/sshd_config.d/90-zerotrust-ca.conf
Protocol 2
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AuthenticationMethods publickey

# Disable static authorized_keys lookups entirely
AuthorizedKeysFile none

# Trust the User CA and enforce per-account principal mapping
TrustedUserCAKeys /etc/ssh/user_ca.pub
AuthorizedPrincipalsFile /etc/ssh/auth_principals/%u
HostCertificate /etc/ssh/ssh_host_ed25519_key-cert.pub

AllowAgentForwarding no
AllowTcpForwarding no
X11Forwarding no
LogLevel VERBOSE
```

On the bastion client side, enforce `ProxyJump` instead of agent forwarding:

```bash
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

## Session Recording & Audit Telemetry

With `LogLevel VERBOSE` enabled on `sshd`, every login logs the **certificate Key ID (`-I`)**, **serial number (`-z`)**, and **CA fingerprint** directly to `systemd-journald`—tying an OS login back to the exact SSO identity that requested the certificate:

```text
2026-10-06T09:14:22Z bastion-01 sshd[18421]: Accepted publickey for deploy from 198.51.100.44 port 51902 ssh2: ED25519-CERT SHA256:k9xQ... ID alice@corp.internal:okta-sub-9921 (serial 4012) CA ED25519 SHA256:7mLp...
```

For full interactive terminal replay on bastion hosts, wrap user shells with **`tlog-rec-session`** (configured as the login shell or via `ForceCommand /usr/bin/tlog-rec-session` in `sshd_config`) or **eBPF-based session auditing** forwarding structured TTY events asynchronously to an append-only SIEM bucket outside the bastion's local disk.

---

## Production Checklist

- **Retire `authorized_keys`:** Set `AuthorizedKeysFile none` once CA auth is rolled out so no silent static backdoors remain.
- **Keep TTLs short:** Issue 4–12 hour certificates tied to live OIDC + MFA posture rather than multi-week certs.
- **Sign Host Keys too:** Distribute `@cert-authority *.prod.internal <host_ca_pubkey>` via MDM/Ansible so users never click past host-key mismatch prompts.
- **Use `ProxyJump`, never `ForwardAgent`:** Keep private keys strictly on client hardware (YubiKey / Secure Enclave).
- **Ship logs off-box:** Stream `sshd` certificate serials and `tlog` session recordings to central immutable storage for incident response.

---

## Thanks for reading!

Until next time — **Otsumachi!! 💙☄️✨**

![Wah](/assets/images/binary/sui.gif)
