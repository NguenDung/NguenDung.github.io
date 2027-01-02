---
title: "CyberDefenders — Phishing Email Header, SPF, DKIM & DMARC Triage"
description: "Step-by-step SOC methodology for reading raw .eml Received chains, verifying SPF/DKIM/DMARC alignment, and safely extracting URLs and attachment hashes."
pubDate: "2025-05-23"
slug: "blueteam-phishing-email-header-and-dmarc-triage"
category: "Forensics"
series: "blueteam"
seriesOrder: 1
difficulty: "Beginner"
tags: ["cyberdefenders", "blue-team", "phishing", "forensics", "threat-hunting", "sql-injection"]
featured: false
comments: true
readingTime: 5
---

Yahallo — **SuiiKawaii** here! 👋✨ Phishing triage is one of the fastest ways to stop an intrusion before an endpoint ever runs a payload, yet raw `.eml` headers still trip up analysts who trust what Outlook displays in the preview pane. Today we'll walk through how I dissect raw SMTP envelopes, trace `Received:` chains, check SPF/DKIM/DMARC alignment, and extract IOCs safely.

![Suisei Intro](/assets/images/manpage/suipad.gif)

---

## Why Display Names and `From:` Headers Lie

SMTP separates the **envelope** used for mail routing from the **RFC 5322 headers** rendered to the recipient. During an SMTP transaction, the sending server declares `MAIL FROM:<bounce@evil-infra.example>` (which lands in `Return-Path:`), while the message body supplies whatever `From:` display name and address the sender wants.

Mail user agents usually hide `Return-Path:` and `Reply-To:`, showing only `"Payroll Support" <payroll@corp-example.com>`. Unless the receiving gateway evaluates cryptographic and DNS-backed authentication—and enforces alignment—an attacker can trivially forge the visible `From:` address.

---

## Tracing the `Received:` Hop Chain Bottom-to-Top

Every mail transfer agent (MTA) prepends a new `Received:` header to the top of the message. That means **the earliest, originating hop sits at the bottom** of the header block, and your organization's perimeter MX sits near the top. Attackers sometimes inject fake `Received:` lines beneath the genuine submission hop, so treat the first hop *above* your trusted gateway boundary as the last unverified relay.

```http
Authentication-Results: mx.corp.local;
    spf=pass (mx.corp.local: domain of bounce@promo-mailer.example designates 198.51.100.42 as permitted sender) smtp.mailfrom=bounce@promo-mailer.example;
    dkim=pass header.i=@promo-mailer.example header.s=k2025 header.b="AbCd1234";
    dmarc=fail (p=REJECT dis=NONE) header.from=corp-partner.example
Received: from mail.corp.local (10.20.4.12) by mailbox01.corp.local with ESMTPS; Fri, 14 Apr 2025 08:14:11 +0000
Received: from relay7.promo-mailer.example (198.51.100.42) by mx.corp.local with ESMTP id 9fA21c; Fri, 14 Apr 2025 08:14:09 +0000
Return-Path: <bounce@promo-mailer.example>
From: "Corp Partner Billing" <billing@corp-partner.example>
Reply-To: <accounting@billing-update-portal.example>
Message-ID: <20250414081408.8812@vps-node-09.localdomain>
Subject: Urgent: Updated Remittance Advice Q2
```

Notice three immediate red flags in this excerpt:
1. **SPF passed for the wrong domain:** `198.51.100.42` is authorized to send as `promo-mailer.example`, not `corp-partner.example`.
2. **DMARC failed on alignment:** Neither `smtp.mailfrom` nor DKIM `header.i` aligns with `header.from=corp-partner.example`.
3. **Divergent `Reply-To:` and `Message-ID:`:** Replies route to a newly registered lookalike domain, and `Message-ID` leaks an unmanaged VPS hostname (`vps-node-09.localdomain`).

---

## Checking SPF, DKIM, and DMARC Records via DNS

Never take a single `Authentication-Results` line on faith when investigating forwarded mail or misconfigured relays. Verify the sender domain's published TXT records directly to see whether the domain owner enforces `p=reject`, `p=quarantine`, or only `p=none` monitoring:

```bash
# Query DMARC, SPF, and DKIM selector TXT records for the spoofed From domain
dig +short TXT _dmarc.corp-partner.example
dig +short TXT corp-partner.example | grep -i "v=spf1"
dig +short TXT k2025._domainkey.promo-mailer.example
```

Example terminal output from an authorized SOC workstation:

```text
"v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s; rua=mailto:dmarc@corp-partner.example"
"v=spf1 include:_spf.google.com -all"
"v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA..."
```

Here `adkim=s` and `aspf=s` demand **strict alignment**—subdomains alone will not pass DMARC—and `-all` is a hard SPF fail. If an email claiming to be `corp-partner.example` reached a user inbox anyway, check whether an upstream allow-list rule or broken ARC (Authenticated Received Chain) trust overrode the gateway verdict.

---

## Safe Artifact Extraction in Python

Never double-click attachments or paste live phishing links into a browser. Use Python's built-in `email` standard library against a read-only copy of the `.eml` file to pull attachment SHA-256 hashes, unwrap links, and defang domains (`http` -> `hxxp`, `.` -> `[.]`) for ticketing:

```python
import email
import hashlib
import re
from email import policy
from pathlib import Path

def defang(url: str) -> str:
    return url.replace("http://", "hxxp://").replace("https://", "hxxps://").replace(".", "[.]")

raw = Path("suspicious.eml").read_bytes()
msg = email.message_from_bytes(raw, policy=policy.default)

print("From:", msg.get("From"))
print("Return-Path:", msg.get("Return-Path"))
print("Reply-To:", msg.get("Reply-To"))
print("\n--- Received Chain (bottom = origin) ---")
for idx, hop in enumerate(reversed(msg.get_all("Received", [])), 1):
    print(f"[{idx}] {' '.join(hop.split())}")

print("\n--- Attachments & SHA-256 ---")
for part in msg.walk():
    filename = part.get_filename()
    if filename:
        payload = part.get_payload(decode=True) or b""
        digest = hashlib.sha256(payload).hexdigest()
        print(f"File: {filename} | Size: {len(payload)}B | SHA256: {digest}")
    elif part.get_content_type() in ("text/plain", "text/html"):
        body = part.get_content()
        for url in sorted(set(re.findall(r"https?://[^\s\"'<>]+", body))):
            print("URL:", defang(url))
```

Running that parser against the quarantined file keeps every byte offline and gives deterministic hashes ready for threat-intel lookups:

```text
From: "Corp Partner Billing" <billing@corp-partner.example>
Return-Path: <bounce@promo-mailer.example>
Reply-To: <accounting@billing-update-portal.example>

--- Received Chain (bottom = origin) ---
[1] from relay7.promo-mailer.example (198.51.100.42) by mx.corp.local with ESMTP id 9fA21c; Fri, 14 Apr 2025 08:14:09 +0000
[2] from mail.corp.local (10.20.4.12) by mailbox01.corp.local with ESMTPS; Fri, 14 Apr 2025 08:14:11 +0000

--- Attachments & SHA-256 ---
URL: hxxps://billing-update-portal[.]example/auth/login?id=4910
File: Remittance_Q2.html | Size: 18432B | SHA256: 4b7e91d0e8f3c6a9c18a2f6e5b2b6e1297a8f3e4d0c1a8b5c2d9e7f6a1b2c3d4
```

Remember to also check for wrapped redirectors like Microsoft Safe Links (`safelinks.protection.outlook.com/?url=...`) or Proofpoint `urldefense.com` URLs so you extract the true destination URL before blocking it at the web proxy.

---

## SOC Triage & Gateway Hardening Takeaways

- **Read hops bottom-up:** Anchor on the `Received:` header written by your own trusted MX rather than trusting older unverified `Received:` lines below it.
- **Verify alignment, not just `pass`:** A green `spf=pass` or `dkim=pass` only validates the `Return-Path` or `d=` domain; DMARC alignment checks whether those match the visible `From:` domain.
- **Hunt lookalike `Reply-To:` and `Message-ID:` headers:** Credential harvesters often authenticate with throwaway domains while steering replies elsewhere.
- **Enforce `p=quarantine` or `p=reject`:** Audit third-party SaaS senders regularly so legitimate bulk mailers use dedicated subdomains and your apex domain stays locked down.

---

## Thanks for reading!

Stay sharp with those mail queues — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/re/sui.gif)
