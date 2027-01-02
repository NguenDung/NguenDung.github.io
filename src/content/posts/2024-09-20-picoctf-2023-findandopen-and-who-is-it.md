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

Two common artifacts sit at the center of everyday SOC triage: a suspicious packet capture paired with a locked archive, and a raw `.eml` export whose `From:` line looks official enough to fool a tired user. **FindAndOpen** and **Who Is It** from picoCTF 2023 strip both scenarios down to their protocol fundamentals—extracting covert payloads out of link-layer and ICMP traffic, and tracing SMTP `Received:` hops past forged display headers.

![Suisei Focus](/assets/images/picoctf/suisei-3.gif)

---

## FindAndOpen: Auditing `dump.pcap` Without Guessing

**FindAndOpen** hands you two files: `dump.pcap` and an encrypted `flag.zip`. Opening Wireshark works, but before clicking through individual frames, terminal triage with `capinfos` and `tshark` gives you the traffic shape in two seconds:

```bash
$ capinfos dump.pcap
$ tshark -r dump.pcap -q -z io,phs
```

`io,phs` (Protocol Hierarchy Statistics) lists every encapsulated protocol and byte count in the capture. Whenever a challenge—or real-world data exfiltration tool—wants to slip strings past noisy HTTP or DNS filters, it frequently stuffs payloads into raw Ethernet frames or ICMP Echo Request/Reply data fields. Under RFC 792, ICMP `Type 8` (Echo) and `Type 0` (Echo Reply) carry an arbitrary optional data payload after the 8-byte header; standard `ping` fills it with predictable ASCII or incrementing bytes, so Base64 blobs or high-entropy chunks stand out immediately.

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

Notice the `validate=True` check: it rejects random alphanumeric strings that only happen to match `[A-Za-z0-9+/=]` without valid padding or 4-character alignment, though in real captures where a payload was truncated mid-stream or lacks trailing `=` padding, you may want to fall back to `validate=False` and strip non-printable bytes.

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

To understand why email spoofing works, separate **RFC 5321 (SMTP envelope)** from **RFC 5322 (message headers)**. The `From:` header displayed by mail clients lives inside the SMTP `DATA` payload—any client can set it to whatever text it wants unless downstream checks enforce alignment. What the sender *cannot* forge is the `Received:` header written by *your own* perimeter mail transfer agent (MTA) when it accepts the TCP connection.

Because each MTA prepends its own `Received:` line at the **top** of the header block, analysts read delivery chains **bottom to top**:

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

Wrapping the registered `person` name inside `picoCTF{...}` solves the challenge. In real investigations, keep an important caveat in mind: when an IP belongs to a VPS or cloud hosting provider like Contabo, the `person` or `role` object in WHOIS/RDAP usually identifies the hosting operator or abuse contact—not the threat actor renting the VM. From there, analysts pivot to passive DNS, TLS certificate transparency logs, and MTA banner patterns to cluster related infrastructure.

---

## Production Hardening & Detection

- **Flag covert ICMP payloads:** Monitor network sensors (Suricata or Zeek) for ICMP Echo traffic with unusually large payload lengths (`dsize > 64`), asymmetric request/reply payload bytes, or high Shannon entropy inside `icmp.data`.
- **Enforce strict mail authentication:** Publish `SPF` records ending in `-all`, sign outbound mail with 2048-bit `DKIM`, and enforce `DMARC` (`p=reject`) with reporting (`rua=`) so spoofed `From:` headers never reach user inboxes silently.
- **Quarantine attachments safely:** Never auto-unpack untrusted `.zip` files in privileged directories; validate member paths (`os.path.realpath` prefix checks) and file magic bytes before rendering or indexing extracted artifacts.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/narnia/sui.gif)
