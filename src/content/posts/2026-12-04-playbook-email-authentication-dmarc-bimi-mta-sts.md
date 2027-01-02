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
readingTime: 6
---

SMTP was designed in 1982 for cooperating university relays, which left it with an identity split that still trips up modern mail infrastructure: the server-to-server **envelope sender** (`MAIL FROM` in `RFC 5321`) and the **header sender** (`From:` in `RFC 5322` that your inbox renders) have no built-in relationship. Open a raw TCP socket to port `25` on an unauthenticated relay in a lab and you can send a message whose bounce address belongs to one domain while the visible `From:` claims `finance@example.com`.

Closing that gap without dropping legitimate billing receipts, CRM campaigns, or forwarded mail requires aligning **SPF**, **DKIM**, and **DMARC**, then locking down SMTP transport with **MTA-STS** and **TLS-RPT**.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Two Senders on One Wire: Envelope vs. Header

Three DNS-published authentication layers check different pieces of an email, and **DMARC** is the glue that forces them to agree with what the recipient actually sees:

| Control | What It Verifies | Why Alone It Isn't Enough |
|---|---|---|
| **SPF** | Sending IP is authorized for the `RFC5321.MailFrom` (bounce) domain | Ignores the visible `From:` header; breaks whenever mail is forwarded |
| **DKIM** | Cryptographic RSA/Ed25519 signature over headers & body by `d=` domain | Any third-party domain can sign with its own `d=` unless aligned |
| **DMARC** | Requires SPF **or** DKIM to **pass AND align** with visible `RFC5322.From` | Needs `rua` telemetry before enforcing `p=reject` on production mail |
| **MTA-STS** | Enforces CA-signed TLS certificates + HTTPS-pinned MX hostnames | Secures SMTP hops in transit; does not authenticate sender identity |

In DMARC, **alignment** means the domain that passed SPF (`MailFrom`) or DKIM (`d=`) matches the organizational domain in `RFC5322.From`. Under **relaxed** alignment (`aspf=r; adkim=r`, the default), subdomains such as `bounce.example.com` align with `example.com` using the Public Suffix List boundary. Under **strict** alignment (`aspf=s; adkim=s`), the domains must match character for character.

```text
  Sending MTA ──[TLS + MTA-STS MX check]──▶ Receiving MTA
       │                                         │
       ├─ RFC5321.MailFrom ──▶ SPF IP check ─────┼─┐
       │                                         │ ├─▶ DMARC Alignment (vs RFC5322.From)
       └─ DKIM-Signature (d=) ─▶ RSA/Ed25519 ────┼─┘       │
                                                           ▼
                                               Pass (deliver) / Fail (quarantine or reject)
```

---

## DNS Records Under the Hood (and Where They Break)

Here is a complete DNS record set for `example.com` with defensive guardrails built in:

```text
; 1. SPF (stay strictly <= 10 DNS-lookup mechanisms; end with -all at enforcement)
example.com.            IN TXT "v=spf1 include:_spf.google.com include:sendgrid.net -all"

; 2. DKIM (2048-bit RSA or Ed25519; rotate selectors rather than overwriting in-place)
s2026a._domainkey.example.com. IN TXT "v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A..."

; 3. DMARC (start p=none, move to quarantine, then reject; collect aggregate reports via rua)
_dmarc.example.com.     IN TXT "v=DMARC1; p=reject; sp=reject; adkim=r; aspf=r; pct=100; rua=mailto:dmarc-rua@example.com; fo=1"

; 4. MTA-STS & TLS-RPT (bump id=YYYYMMDDHHMMSS whenever policy text changes)
_mta-sts.example.com.   IN TXT "v=STSv1; id=20261204090000Z"
_smtp._tls.example.com. IN TXT "v=TLSRPTv1; rua=mailto:tls-rpt@example.com"

; 5. BIMI (optional brand logo in supporting inboxes; requires p=quarantine/reject + VMC)
default._bimi.example.com. IN TXT "v=BIMI1; l=https://assets.example.com/bimi/logo.svg; a=https://assets.example.com/bimi/vmc.pem"
```

### Subtle RFC Failure Modes to Watch
- **The 10-lookup cap and 2-void-lookup cap (`PermError`):** Per RFC 7208, nested `include:`, `a`, `mx`, `ptr`, `exists`, and `redirect=` mechanisms count toward a hard limit of **10 DNS lookups** per evaluation. Less well known is the **2 void-lookup limit**: if more than two mechanisms return `NXDOMAIN` or zero answers (`NOERROR` with 0 RRs), the evaluator aborts with `PermError`, causing SPF to fail unpredictably.
- **DKIM canonicalization and mailing-list mangling:** Set `c=relaxed/relaxed` when generating DKIM signatures so minor whitespace folding survives transit. Even then, legacy mailing lists or security gateways that append `[External]` to `Subject:` or inject footer banners invalidate `bh=` (body hash) and signed headers. Sign critical headers (`from:to:subject:date:message-id`) and rely on **ARC (`Authenticated Received Chain`)** headers when traversing trusted forwarders.
- **Unmonitored subdomains (`sp=`):** Always set `sp=reject` (or publish explicit `v=spf1 -all` + `_dmarc` on unused subdomains) so attackers cannot spoof `dev.example.com` or `mail.example.com`.
- **The `fo=1` privacy trade-off:** Setting `fo=1` asks receivers to send forensic failure reports whenever *either* SPF or DKIM fails, which can expose message metadata to external report processors; start with `rua=` aggregate XML and restrict `fo=` if your mail contains sensitive subject lines.

---

## Enforcing Transport Security with MTA-STS, TLS-RPT & BIMI

Opportunistic `STARTTLS` leaves SMTP vulnerable to active downgrade attacks: an on-path adversary simply overwrites `250-STARTTLS` with spaces (`250-XXXXXXXX`), forcing the sending server back to cleartext. Because DNSSEC/DANE adoption remains uneven across SaaS mail providers, **MTA-STS** binds MX authentication to standard WebPKI HTTPS instead.

Receiving domains publish a TXT version signal at `_mta-sts.example.com` and host the canonical policy at `https://mta-sts.example.com/.well-known/mta-sts.txt`:

```text
version: STSv1
mode: enforce
mx: aspmx.l.google.com
mx: *.aspmx.l.google.com
max_age: 604800
```

Deploy with `mode: testing` first and ingest daily **TLS-RPT** JSON reports sent to `_smtp._tls.example.com`. Look specifically for `sts-policy-fetch-error` (TLS/SNI misconfigurations on the `mta-sts.` web host) and `certificate-host-mismatch` across your MX pool. Only after zero errors appear for a full caching window should you flip `mode: enforce` and update the `_mta-sts` TXT `id=` timestamp—otherwise senders continue caching the stale policy until `max_age` expires.

For **BIMI**, confirm two prerequisites before buying a Verified Mark Certificate (`a=` VMC PEM): DMARC must already be enforced at `p=quarantine; pct=100` or `p=reject`, and the logo must conform strictly to **SVG Tiny PS** (no scripts, external links, or `x=`/`y=` root attributes).

---

## Auditing Live Domains and Reading `rua` Reports

Before tightening any policy, verify DNS records, HTTPS policy headers, MX TLS certificates, and recursive SPF depth from the shell:

```bash
# 1. Inspect DMARC and MTA-STS TXT signals
dig +short TXT _dmarc.example.com
dig +short TXT _mta-sts.example.com

# 2. Fetch the MTA-STS HTTPS policy and verify HTTP 200 without redirect loops
curl -fsS https://mta-sts.example.com/.well-known/mta-sts.txt

# 3. Verify SMTP STARTTLS certificate chain and hostname match against the MX
openssl s_client -starttls smtp -connect aspmx.l.google.com:25 \
  -verify_hostname aspmx.l.google.com -verify_return_error </dev/null 2>&1 \
  | grep -E "Verify return code|Protocol|Cipher"

# 4. Quick SPF mechanism count check (inspect nested includes manually or with checkdmarc)
dig +short TXT example.com | tr ' ' '\n' | grep -E '^(include:|a$|mx$|ptr|exists:|redirect=)'
```

When parsing daily DMARC `rua` XML reports, pay close attention to how **legitimate forwarding** appears:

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

Here, `198.51.100.44` rewrote `MailFrom` to `forwarder.example.org` (or forwarded without Sender Rewriting Scheme), so SPF failed alignment (`forwarder.example.org` != `example.com`). Because the original `s2026a` DKIM signature stayed intact, DMARC still evaluated to `pass` and delivered all 12 messages even under `p=reject`.

---

## Staged Rollout & Production Detection

1. **Inventory every shadow sender (`p=none`):** Collect 2–4 weeks of `rua` XML data to uncover forgotten CRM, ticketing, billing, and CI mailers sending as `@example.com`.
2. **Fix DKIM alignment first:** Issue dedicated custom DKIM selectors per SaaS vendor instead of cramming `include:` chains past SPF's 10-lookup ceiling.
3. **Ramp enforcement carefully:** Step through `p=none` -> `p=quarantine; pct=10` -> `p=quarantine; pct=100` -> `p=reject; pct=100`. Remember that `pct=10` applies only to failing messages, and when `p=reject; pct=10`, most receivers treat sampled failures as `quarantine` rather than dropping them outright.
4. **Alert on authentication telemetry:** Wire `rua` and `tls-rpt` ingestion into your SIEM to alert on sudden spikes in `dkim=fail; spf=fail` from unfamiliar ASNs (active spoofing campaigns), expired DKIM selector lookups, or `sts-policy-invalid` errors.
5. **Lock parked domains:** Publish `v=spf1 -all` and `v=DMARC1; p=reject; sp=reject; rua=mailto:dmarc-rua@example.com` on every non-sending domain in your portfolio.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)
