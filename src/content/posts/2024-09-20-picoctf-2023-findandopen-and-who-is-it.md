---
title: "picoCTF (2023) — FindAndOpen & Who Is It (Email & PCAP Forensics)"
description: "Combining Wireshark Ethernet/ICMP payload inspection in FindAndOpen with WHOIS/email header attribution in Who Is It."
pubDate: "2024-11-17"
slug: "picoctf-2023-findandopen-and-who-is-it"
category: "Forensics"
series: "picoctf"
seriesOrder: 32
difficulty: "Beginner"
tags: ["picoctf", "forensics", "wireshark", "recon", "encoding"]
comments: true
readingTime: 4
---

Halloo — **SuiiKawaii** dessu! ✨ Today we are pairing two beginner-friendly **picoCTF 2023** forensics challenges that mirror real SOC triage work: **FindAndOpen** (pulling hidden credentials out of a packet capture to unlock an archive) and **Who Is It** (attributing an email's real sending infrastructure from raw `.eml` headers).

![Suisei Focus](/assets/images/picoctf/suisei-8.gif)

---

## Challenge Context

Both challenges hand you common incident-response artifacts without requiring custom exploit code:

- **FindAndOpen** provides two files: a packet capture (`dump.pcap`) and a password-protected archive (`flag.zip`). The goal is to find the hidden passphrase inside the network traffic and extract the flag.
- **Who Is It** provides a single exported email (`email-export.eml`) claiming to come from an official sender, asking you to identify the real person or organization registered to the originating IP address.

---

## Part 1: FindAndOpen — Carving Passwords from `dump.pcap`

When opening an unknown `.pcap`, start by checking protocol hierarchy and looking for non-standard payloads in low-level protocols like ICMP or raw Ethernet frames. Instead of scrolling manually through hundreds of packets, `tshark` lets us inspect frame summaries and dump raw data payloads directly from the terminal:

```bash
# 1. Summarize protocols present in the capture
tshark -r dump.pcap -q -z io,phs

# 2. Inspect ICMP or malformed/unusual Ethernet frames carrying ASCII/Base64 strings
tshark -r dump.pcap -Y "icmp || data" -T fields -e frame.number -e ip.src -e data.data
```

In `dump.pcap`, several frames contain Base64-encoded strings embedded inside Ethernet/ICMP payloads—a classic way challenges hide breadcrumbs alongside decoy traffic. Decoding the suspect Base64 strings with Python reveals both a partial hint and the ZIP passphrase:

```bash
# Filter printable Base64 candidates from raw packet payloads and decode them
tshark -r dump.pcap -T fields -e data.text 2>/dev/null \
  | grep -E "^[A-Za-z0-9+/=]{12,}$" \
  | sort -u \
  | while read -r b64; do
      printf "%s -> " "$b64"
      echo "$b64" | base64 -d 2>/dev/null | tr -cd '\11\12\15\40-\176'
      echo ""
    done
```

Once you isolate the decoded passphrase (a Base64-decoded credential string carved directly from the Ethernet/ICMP frames), pass it to `unzip` inside an isolated working directory and verify the extracted artifact type before printing it:

```bash
$ unzip -P "<decoded_pcap_password>" flag.zip -d ./extracted
Archive:  flag.zip
  inflating: ./extracted/flag.txt

$ file ./extracted/flag.txt && cat ./extracted/flag.txt
./extracted/flag.txt: ASCII text
picoCTF{R34ding_p4ck3ts_...}
```

Inspecting `file` output before running `cat` is a good habit whenever carving archives from captures—if a challenge wraps a binary, nested archive, or PNG instead of plain text, you spot it immediately instead of flooding your terminal with raw bytes.

---

## Part 2: Who Is It — Tracing `Received:` Hops & WHOIS

For **Who Is It**, attackers routinely forge the `From:` display header in phishing emails because SMTP `DATA` headers are arbitrary client-supplied text. Every mail transfer agent (MTA) along the delivery path prepends its own `Received:` header at the top of the message, so analysts read `Received:` headers **from bottom to top**—the lowest external `Received:` hop identifies the first relay that accepted the message from the originating host (`173.249.33.206`), while `Authentication-Results` (`SPF`, `DKIM`, `DMARC`) reveals whether the sending domain authorized that host.

```text
From: "Official Support" <support@trusted-brand.example>
To: analyst@ctf.local
Subject: Urgent Account Verification
...
Received: from mail.relay.local (localhost [127.0.0.1])
        by mx.ctf.local with ESMTP id 9f8a12;
Received: from unknown (HELO sender-node) ([173.249.33.206])
        by mail.relay.local with ESMTP id 4c1b77;
```

Ignore loopback (`127.0.0.1`) and internal relay hops; the originating public IP recorded by the perimeter relay is `173.249.33.206`. Querying `whois` against that address retrieves the regional internet registry (RIPE/ARIN) record for the assigned netblock owner:

```bash
$ grep -i "^Received:" email-export.eml
$ whois 173.249.33.206 | grep -iE "netname|org-name|person|descr|role"
netname:        EU-CONTABO-20170104
descr:          Contabo GmbH
person:         Wilhelm Zander
```

Wrapping the registered `person` name (as requested by the challenge prompt) inside `picoCTF{...}` completes **Who Is It**! Note that in real-world investigations involving shared VPS providers, the netblock `person` or `role` field typically points to the hosting operator or abuse contact rather than the end tenant—so SOC analysts pivot from WHOIS into passive DNS, ASN reputation, and mail-server banner fingerprints.

---

## Forensic Takeaways

- **Automate triage with `tshark`:** Before opening heavy GUIs, run `io,phs` and `-T fields` extraction to surface odd ICMP or raw Ethernet payloads in seconds.
- **Never trust `From:` headers alone:** Attribution always starts at the earliest external `Received:` hop, correlated with `Authentication-Results` (`SPF`, `DKIM`, `DMARC`) and `whois` / ASN ownership.
- **Extract safely:** Always unpack recovered archives into a dedicated subdirectory with `unzip -d` and inspect extracted file types before viewing them.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
