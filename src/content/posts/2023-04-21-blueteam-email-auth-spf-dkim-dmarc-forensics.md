---
title: "CyberDefenders — Email Header Forensics: SPF, DKIM, DMARC & Relay Hops"
description: "Reading `Received:` chains bottom-up, spotting spoofed `From:` vs `Return-Path:`, and auditing DMARC alignment during phishing triage."
pubDate: "2023-05-07"
slug: "blueteam-email-auth-spf-dkim-dmarc-forensics"
category: "Forensics"
series: "blueteam"
seriesOrder: 7
difficulty: "Beginner"
tags: ["cyberdefenders","blue-team","phishing","forensics","networking"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 5
---

Konmachi!! **SuiiKawaii** here! 👋✨ When a suspicious `.eml` hits your SOC queue claiming to be an urgent wire request from the CFO, the email body is rarely where the truth lives. Mail servers prepend delivery receipts from top to bottom, leaving a cryptographic and network trail across `Received:`, `Return-Path:`, `DKIM-Signature:`, and `Authentication-Results:`. Let's walk through how to audit these headers systematically during CyberDefenders and real-world phishing triage.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## 1. Incident Context: Two Identities in Every Email

SMTP separates the **envelope sender** (RFC 5321 `MAIL FROM`, recorded by the receiving server as `Return-Path:`) from the **header sender** (RFC 5322 `From:`, which mail clients display to the victim). Without authentication and alignment checks, an attacker can set `MAIL FROM: <bounce@evil-infra.example>` to pass SPF for their own throwaway domain while forging `From: "Finance Director" <cfo@corp-target.example>` in the message body.

To catch this during triage, blue teamers evaluate three layered protocols:
- **SPF (Sender Policy Framework):** Checks whether the sending MTA's IP address is authorized by the `Return-Path` domain's DNS `TXT` record.
- **DKIM (DomainKeys Identified Mail):** Verifies an RSA/Ed25519 signature (`DKIM-Signature`) over specific headers (`h=`) and body hash (`bh=`) using a public key published at `<selector>._domainkey.<d=domain>`.
- **DMARC:** Requires **alignment**—either SPF (`Return-Path` domain) or DKIM (`d=` domain) must pass *and* match the visible `From:` domain (exact match under strict mode, or organizational domain match under relaxed mode).

---

## 2. Reading a Real `.eml` Header Chain

When inspecting raw headers, always read `Received:` lines **from bottom to top** (earliest hop to final recipient MX). Crucially, treat any hops *below* the first relay your organization controls with skepticism, because an attacker can inject arbitrary forged `Received:` lines before handing the message to the first external MX.

```email
Return-Path: <mailer@promo-notify.example>
Delivered-To: analyst@corp-blue.example
Received: by mx01.corp-blue.example (Postfix) with ESMTPS id 9A41C20F11
        for <analyst@corp-blue.example>; Sun, 07 May 2023 09:14:22 +0000 (UTC)
Authentication-Results: mx01.corp-blue.example;
        spf=pass (corp-blue.example: domain of mailer@promo-notify.example designates 198.51.100.44 as permitted sender) smtp.mailfrom=mailer@promo-notify.example;
        dkim=pass header.d=promo-notify.example header.s=s1 header.b=k9LmP2Qx;
        dmarc=fail (p=NONE sp=NONE dis=NONE) header.from=corp-blue.example
Received: from mail.promo-notify.example (mail.promo-notify.example [198.51.100.44])
        by mx01.corp-blue.example with ESMTP id 44B8E1002A
        for <analyst@corp-blue.example>; Sun, 07 May 2023 09:14:21 +0000 (UTC)
Received: from [10.0.2.15] (localhost [127.0.0.1])
        by internal-trusted.corp-blue.example with SMTP id FAKE01;
        Sun, 07 May 2023 09:10:00 +0000 (UTC)
DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=promo-notify.example; s=s1;
        h=from:to:subject:date:message-id; bh=47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=;
        b=k9LmP2Qx...
From: "IT Helpdesk" <security@corp-blue.example>
Reply-To: <support-desk@lookalike-portal.example>
To: <analyst@corp-blue.example>
Subject: Urgent MFA Token Resync Required
```

Look closely at the three red flags here:
1. **SPF and DKIM both "passed", yet DMARC failed:** `198.51.100.44` genuinely belonged to `promo-notify.example` (so `spf=pass` and `dkim=pass` succeeded for that domain), but neither domain aligns with `header.from=corp-blue.example`. Because `corp-blue.example` had `p=NONE` in DMARC, the spoofed message was delivered instead of rejected.
2. **Forged bottom `Received:` hop:** The bottom line claims `internal-trusted.corp-blue.example` sent the mail four minutes earlier, but `mx01.corp-blue.example` directly recorded receiving the connection from `198.51.100.44`. Any hop injected beneath the attacker's egress MTA (`198.51.100.44`) is untrusted fabrications.
3. **`Reply-To:` diversion:** Replies silently route off-domain to `lookalike-portal.example`.

---

## 3. Verifying DNS Records & Selectors

During live triage, verify what policies the spoofed domain (`corp-blue.example`) and the sending domain (`promo-notify.example`) actually publish in DNS:

```bash
# 1. Check SPF record for the envelope domain
$ dig +short TXT promo-notify.example | grep -i "v=spf1"
"v=spf1 ip4:198.51.100.44 -all"

# 2. Fetch the DKIM public key using d= and s= from DKIM-Signature
$ dig +short TXT s1._domainkey.promo-notify.example
"v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA..."

# 3. Audit the impersonated brand's DMARC enforcement posture
$ dig +short TXT _dmarc.corp-blue.example
"v=DMARC1; p=none; rua=mailto:dmarc-reports@corp-blue.example"
```

---

## 4. Automating Header Extraction in Python

For multi-email CyberDefenders artifacts or bulk SOC triage, parsing `.eml` files with Python's standard `email` library avoids regex mistakes across folded multi-line headers:

```python
#!/usr/bin/env python3
"""Extract chronological Received hops and alignment metadata from an .eml file."""
import email
from email import policy
from email.utils import parseaddr
from pathlib import Path
import re


def domain_of(addr: str) -> str:
    _, email_addr = parseaddr(addr)
    return email_addr.split("@")[-1].lower() if "@" in email_addr else ""


def triage_eml(path: str) -> None:
    msg = email.message_from_bytes(Path(path).read_bytes(), policy=policy.default)
    from_dom = domain_of(msg.get("From", ""))
    ret_dom = domain_of(msg.get("Return-Path", ""))
    reply_dom = domain_of(msg.get("Reply-To", ""))

    dkim = msg.get("DKIM-Signature", "")
    dkim_match = re.search(r"\bd=([^;\s]+)", dkim)
    dkim_dom = dkim_match.group(1).lower() if dkim_match else "none"

    print(f"From Domain       : {from_dom}")
    print(f"Return-Path Domain: {ret_dom} (SPF aligned: {from_dom == ret_dom})")
    print(f"DKIM d= Domain    : {dkim_dom} (DKIM aligned: {from_dom == dkim_dom})")
    print(f"Reply-To Domain   : {reply_dom or 'none'}")
    print("\nRelay Hops (oldest/bottom -> newest/top):")

    received_headers = msg.get_all("Received", [])
    for idx, hop in enumerate(reversed(received_headers), start=1):
        single_line = " ".join(hop.split())
        print(f"  [{idx}] {single_line[:110]}")


if __name__ == "__main__":
    triage_eml("phish_sample.eml")
```

---

## 5. Hardening & SOC Checklist

- **Enforce `p=reject` after monitoring:** Move organizational domains from `p=none` -> `p=quarantine` -> `p=reject` (`_dmarc.example.com`) once `rua=` aggregate reports confirm all legitimate mailers sign with aligned DKIM/SPF.
- **Lock down parked domains:** Publish `v=spf1 -all` and `v=DMARC1; p=reject; sp=reject;` on non-sending domains so attackers cannot abuse them for `spf=pass` lookalike spoofing.
- **Trust only your own `Authentication-Results`:** Strip or ignore pre-existing `Authentication-Results` headers injected upstream before your perimeter MX.
- **Quarantine `From:` vs `Reply-To:` mismatches:** Flag external inbound mail whose display name matches an internal executive or carries an unaligned `Reply-To` domain.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)
