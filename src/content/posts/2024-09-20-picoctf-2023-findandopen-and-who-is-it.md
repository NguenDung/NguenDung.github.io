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
readingTime: 5
---

During incident triage, you rarely get a clean narrative—you get raw artifacts: a packet capture paired with a password-protected archive, or an `.eml` export whose `From:` line looks plausible enough to pass a quick glance. **FindAndOpen** and **Who Is It** from picoCTF 2023 cut straight to the protocol layers that matter in both cases: pulling covert bytes out of Ethernet/ICMP encapsulation, and reading SMTP `Received:` chains past forged display headers.

![Suisei Focus](/assets/images/picoctf/suisei-3.gif)

---

## FindAndOpen: Auditing `dump.pcap` Without Guessing

**FindAndOpen** hands you two files: `dump.pcap` and an encrypted `flag.zip`. Opening Wireshark works, but before clicking through individual frames, terminal triage with `capinfos` and `tshark` gives you the traffic shape in two seconds:

```bash
$ capinfos dump.pcap
$ tshark -r dump.pcap -q -z io,phs
```

`io,phs` (Protocol Hierarchy Statistics) lists every encapsulated protocol and byte count in the capture. Inside `dump.pcap`, each frame stacks headers cleanly from link layer upward—Ethernet II (14 bytes, EtherType `0x0800` for IPv4), IPv4 (20 bytes, protocol `1` for ICMP), and an 8-byte ICMP header (`Type`, `Code`, `Checksum`, `Identifier`, `Sequence`)—before reaching optional payload bytes. Whenever an exfiltration tool or challenge wants to slip strings past HTTP/DNS-centric rules, it stuffs bytes into raw Ethernet frames (`eth.type` anomalies) or ICMP Echo Request/Reply data (`Type 8` / `Type 0` under RFC 792), where standard `ping` normally writes predictable incrementing or repeating padding.

Pull those candidate frames directly with a `tshark` display filter:

```bash
$ tshark -r dump.pcap -Y "icmp || data" -T fields -e frame.number -e ip.src -e data.data
```

In `dump.pcap`, several frames embed Base64-encoded strings alongside decoy breadcrumbs. Instead of copying strings manually one packet at a time, extract `data.text` (or decode `data.data` hex), deduplicate Base64-like tokens, and inspect what they decode to:

```python
import base64
import re
import subprocess

raw = subprocess.check_output(
    ["tshark", "-r", "dump.pcap", "-T", "fields", "-e", "data.text"],
    text=True,
    stderr=subprocess.DEVNULL,
)

for token in sorted(set(re.findall(r"[A-Za-z0-9+/=]{12,}", raw))):
    try:
        decoded = base64.b64decode(token, validate=True).decode("utf-8", errors="replace")
        if decoded.isprintable():
            print(f"{token} -> {decoded}")
    except Exception:
        continue
```

Notice two practical subtleties in that extraction loop. First, `validate=True` rejects ordinary words that match `[A-Za-z0-9+/=]` without valid padding or 4-character block alignment, though if a capture truncates a packet mid-stream or strips trailing `=` padding, you may need `validate=False` (or URL-safe `urlsafe_b64decode`) and filter on printable output. Second, Wireshark only populates `data.text` when bytes decode cleanly as text; querying `data.data` instead returns raw hex for *every* unrecognized trailing payload, which you can pass through `bytes.fromhex()` to catch binary headers or mixed-byte chunks.

### Safe Archive Extraction Habits

Once you isolate the recovered passphrase from the decoded Ethernet/ICMP strings, inspect the archive directory *before* unpacking it, then extract into an isolated folder:

```bash
$ unzip -l flag.zip
$ unzip -P "<decoded_pcap_password>" flag.zip -d ./extracted
Archive:  flag.zip
  inflating: ./extracted/flag.txt

$ file ./extracted/flag.txt && cat ./extracted/flag.txt
./extracted/flag.txt: ASCII text
picoCTF{R34ding_p4ck3ts_...}
```

Checking `unzip -l` first catches **Zip Slip** traversal paths (`../../.ssh/authorized_keys`) or unexpectedly huge uncompressed sizes (zip bombs), and running `file` before `cat` prevents raw binary bytes or terminal escape sequences from corrupting your shell if the archive contains an image or ELF instead of ASCII text.

---

## Who Is It: Why `From:` Lies and `Received:` Doesn't

**Who Is It** drops a single `email-export.eml` file claiming to originate from an official sender and asks who actually owns the originating IP address.

To understand why email spoofing works, separate **RFC 5321 (SMTP envelope)** from **RFC 5322 (message headers)**. The `From:` header shown by mail clients lives inside the `DATA` payload alongside `Subject:`—any client can set `From:` to arbitrary display text unless strict alignment checks reject it. Even `SPF` only validates the envelope `MAIL FROM` bounce domain by default: without `DMARC` (`p=reject` aligning `Header.From` with `SPF` or `DKIM`), an attacker can pass `SPF` on a throwaway domain while forging the visible `From:` address.

What the sender *cannot* forge is the `Received:` line written by *your own* perimeter mail transfer agent (MTA) when it accepts the TCP connection. Look closely at `Received:` anatomy: `from <EHLO-string> (<rDNS> [<peer-ip>]) by <your-mx> ...`. The remote client supplies `<EHLO-string>`, whereas your MTA fills `[<peer-ip>]` directly from the kernel's `getpeername(2)` socket peer address. Because each hop prepends its `Received:` header at the **top** of the block, analysts read delivery chains **bottom to top**:

```text
  [Top of .eml]    From: "Official Support" <support@trusted-brand.example>   <-- attacker-controlled
                   Authentication-Results: spf=fail ... dmarc=fail
                   Received: from mail.relay.local (127.0.0.1) by mx.ctf.local  <-- internal handoff
  [Read upward]    Received: from unknown ([173.249.33.206]) by mail.relay.local <-- perimeter MX recorded true peer IP
  [Bottom of .eml]
```

Ignore internal loopback hops (`127.0.0.1`) and look at the earliest external peer IP recorded by a trusted receiving server: `173.249.33.206`. Always cross-check `Authentication-Results` (`SPF`, `DKIM`, `DMARC`) alongside it—if `SPF` fails for the claimed domain and no valid `DKIM` signature aligns with `From:`, the display sender is spoofed.

### Attributing the IP with `whois` and RDAP

Querying `whois` (or the newer JSON-based **RDAP** protocol, which is much easier to script in incident pipelines) returns the regional internet registry record from RIPE NCC:

```bash
$ grep -i "^Received:" email-export.eml
$ whois 173.249.33.206 | grep -iE "netname|org-name|person|descr|role"
netname:        EU-CONTABO-20170104
descr:          Contabo GmbH
person:         Wilhelm Zander

$ curl -s https://rdap.db.ripe.net/ip/173.249.33.206 | python3 -m json.tool | head -n 25
```

Wrapping the registered `person` name inside `picoCTF{...}` solves the challenge. In modern investigations, expect two real-world caveats: GDPR/privacy redactions on RIPE and ARIN records frequently hide individual `person` fields behind generic `abuse-c` or `org-name` objects, and when an IP belongs to a VPS provider like Contabo, WHOIS/RDAP identifies the hosting operator rather than the tenant renting the box. Also ignore spoofable convenience headers like `X-Originating-IP` unless stamped by a trusted internal relay; pivot instead from the verified perimeter `[<peer-ip>]` to passive DNS, TLS certificate transparency logs, and MTA banner fingerprints.

---

## Production Hardening & Detection

- **Flag covert ICMP payloads:** Monitor network sensors (Zeek or Suricata) for oversized ICMP Echo packets (`alert icmp any any -> any any (msg:"Oversized ICMP Echo payload"; itype:8; dsize:>64; sid:1000001; rev:1;)`), asymmetric request/reply byte sizes, or high Shannon entropy inside `icmp.data`.
- **Enforce aligned mail authentication:** Publish `SPF` ending in `-all`, sign outbound mail with 2048-bit `DKIM`, and enforce `DMARC` (`p=reject`) with `rua=` aggregate reporting so unaligned `From:` headers are blocked before reaching mailboxes.
- **Quarantine archives safely:** Never auto-extract untrusted `.zip` files into privileged paths; verify resolved extraction paths stay inside the target directory (`os.path.realpath(dest).startswith(base_dir)`), cap uncompressed size (`file_size`), and check file magic bytes before rendering artifacts.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/narnia/sui.gif)
