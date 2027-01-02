---
title: "Domain Email Security Playbook: SPF, DKIM, DMARC p=reject & MTA-STS"
description: "Achieving strict DMARC enforcement without breaking legitimate transactional mail — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-10-31"
slug: "playbook-email-authentication-dmarc-bimi-mta-sts"
category: "Playbooks"
difficulty: "Beginner"
tags: ["playbook", "phishing", "blue-team", "networking"]
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ In this defensive infrastructure playbook we cover **Domain Email Security: SPF, DKIM, DMARC `p=reject` & MTA-STS**, detailing how to eliminate exact-domain spoofing and enforce encrypted transport **without dropping legitimate transactional mail**.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Email Spoofing Threat Model & Alignment Fundamentals

SMTP by itself has no built-in sender authentication: any host on the internet can connect to port `25` and claim `From: finance@example.com`. Attackers exploit unauthenticated domains for executive impersonation, credential phishing, and invoice fraud, while passive network observers can downgrade unencrypted SMTP `STARTTLS` hops when transport enforcement is missing.

Three DNS-backed protocols work together to close the spoofing gap, and a fourth (**MTA-STS**) locks down transport security:

| Control | What It Verifies | Why Alone It Isn't Enough |
|---|---|---|
| **SPF** | Sending IP is authorized for the `RFC5321.MailFrom` (bounce) domain | Doesn't validate the visible `From:` header; breaks on email forwarding |
| **DKIM** | Cryptographic RSA/Ed25519 signature over headers & body by `d=` domain | Any third-party domain can sign with its own `d=` unless aligned |
| **DMARC** | Requires SPF **or** DKIM to **pass AND align** with visible `RFC5322.From` | Needs gradual `rua` monitoring before enforcing `p=reject` |
| **MTA-STS** | Enforces valid CA-signed TLS certificates + HTTPS-pinned MX list | Protects SMTP in transit; doesn't authenticate sender identity |

The magic word in DMARC is **alignment**: either the SPF `MailFrom` domain or the DKIM `d=` signing domain must match the organizational domain in the user-visible `From:` header.

---

## SPF, DKIM & DMARC: From `p=none` to `p=reject`

Here is a complete, production-ready DNS record set for `example.com`. Note the key engineering guardrails embedded directly in the records:

```text
; 1. SPF (stay strictly <= 10 DNS-lookup mechanisms; end with -all at enforcement)
example.com.            IN TXT "v=spf1 include:_spf.google.com include:sendgrid.net -all"

; 2. DKIM (2048-bit RSA or Ed25519; rotate selectors rather than overwriting in-place)
s2026a._domainkey.example.com. IN TXT "v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A..."

; 3. DMARC (start p=none, move to quarantine, then reject; send aggregate reports to rua)
_dmarc.example.com.     IN TXT "v=DMARC1; p=reject; sp=reject; adkim=r; aspf=r; pct=100; rua=mailto:dmarc-rua@example.com; fo=1"

; 4. MTA-STS & TLS-RPT (bump id=YYYYMMDDHHMMSS whenever policy text changes)
_mta-sts.example.com.   IN TXT "v=STSv1; id=20261031090000Z"
_smtp._tls.example.com. IN TXT "v=TLSRPTv1; rua=mailto:tls-rpt@example.com"

; 5. BIMI (optional brand logo in supporting inboxes; requires p=quarantine/reject + VMC)
default._bimi.example.com. IN TXT "v=BIMI1; l=https://assets.example.com/bimi/logo.svg; a=https://assets.example.com/bimi/vmc.pem"
```

### Common SPF Pitfalls to Avoid
- **The 10-lookup limit (`PermError`):** Nested `include:`, `a`, `mx`, `ptr`, and `redirect=` modifiers count toward a hard cap of **10 DNS lookups** per evaluation. Exceeding 10 returns `PermError`, causing SPF to fail unpredictably.
- **Unmonitored subdomains (`sp=`):** Always set `sp=reject` (or publish explicit `v=spf1 -all` + `_dmarc` on parked subdomains) so attackers cannot spoof `mail.example.com` or `dev.example.com`.

---

## Transport Hardening with MTA-STS, TLS-RPT & BIMI

Opportunistic `STARTTLS` allows an active on-path attacker to strip the `250-STARTTLS` advertisement and downgrade SMTP delivery to cleartext. **MTA-STS** fixes this by serving an HTTPS-authenticated policy file at `https://mta-sts.<domain>/.well-known/mta-sts.txt`:

```text
version: STSv1
mode: enforce
mx: aspmx.l.google.com
mx: *.aspmx.l.google.com
max_age: 604800
```

Deploy with `mode: testing` first and review daily **TLS-RPT** JSON reports sent to `_smtp._tls.example.com`. Once reports show zero certificate hostname mismatches or expired certs across all MX hosts, switch `mode: testing` → `mode: enforce` and update the `_mta-sts` TXT `id=` timestamp.

For **BIMI**, remember two prerequisites: DMARC must already be at `p=quarantine` (`pct=100`) or `p=reject`, and major webmail providers require an SVG Tiny PS logo accompanied by a Verified Mark Certificate (`a=` VMC PEM).

---

## DNS Verification & Aggregate Report Inspection

Before promoting DMARC or MTA-STS, verify live DNS records, HTTPS policy headers, and SMTP TLS handshakes from the CLI:

```bash
$ dig +short TXT _dmarc.example.com
"v=DMARC1; p=reject; sp=reject; adkim=r; aspf=r; pct=100; rua=mailto:dmarc-rua@example.com; fo=1"

$ curl -fsS https://mta-sts.example.com/.well-known/mta-sts.txt
version: STSv1
mode: enforce
mx: aspmx.l.google.com
max_age: 604800

$ openssl s_client -starttls smtp -connect aspmx.l.google.com:25 -verify_return_error </dev/null 2>&1 | grep -E "Verify return code|Protocol|Cipher"
New, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384
    Verify return code: 0 (ok)
```

When reading daily DMARC `rua` XML reports, look closely at how **forwarding** behaves:

```xml
<record>
  <row>
    <source_ip>198.51.100.44</source_ip>
    <count>12</count>
    <policy_evaluated>
      <disposition>none</disposition>
      <dkim>pass</dkim>
      <spf>fail</spf>
    </policy_evaluated>
  </row>
  <identifiers>
    <header_from>example.com</header_from>
  </identifiers>
  <auth_results>
    <dkim><domain>example.com</domain><selector>s2026a</selector><result>pass</result></dkim>
    <spf><domain>forwarder.example.org</domain><result>pass</result></spf>
  </auth_results>
</record>
```

Even though SPF fails alignment (`forwarder.example.org` ≠ `example.com`) when a recipient forwards mail, **aligned DKIM survives forwarding** as long as headers/body remain intact—keeping legitimate mail delivered under `p=reject`!

---

## Rollout Runbook Without Breaking Transactional Mail

1. **Inventory every sender (`p=none`):** Collect 2–4 weeks of `rua` reports to catch SaaS tools (CRM, billing, support desks, CI notifications) sending as `@example.com`.
2. **Fix DKIM alignment everywhere:** Configure custom `DKIM` CNAME/TXT selectors on every legitimate third-party sender rather than bloating SPF past 10 lookups.
3. **Ramp enforcement safely:** Move `p=none` → `p=quarantine; pct=10` → `p=quarantine; pct=100` → `p=reject; pct=100` while watching `rua` pass rates.
4. **Lock parked domains:** For domains that never send email, publish `v=spf1 -all` and `v=DMARC1; p=reject; sp=reject; rua=mailto:...`.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)
