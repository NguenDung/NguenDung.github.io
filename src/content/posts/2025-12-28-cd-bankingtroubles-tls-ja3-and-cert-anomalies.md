---
title: "CyberDefenders — BankingTroubles: Hunting Self-Signed Certs & JA3 Fingerprints"
description: "Using TLS JA3/JA4 fingerprints and SNI mismatches to surface anomalous traffic — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-02-16"
slug: "cd-bankingtroubles-tls-ja3-and-cert-anomalies"
category: "Forensics"
series: "blueteam"
seriesOrder: 14
difficulty: "Intermediate"
tags: ["cyberdefenders", "forensics", "wireshark", "blue-team"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 5
---

Konbanwa, **SuiiKawaii** here! 💙✨ In **CyberDefenders — BankingTroubles: Hunting Self-Signed Certs & JA3 Fingerprints**, the adversary hides C2 communications inside TLS. Even without session keys (`SSLKEYLOGFILE`), TLS handshakes leak huge amounts of structural metadata—cipher preferences, elliptic curves, SNI headers, and X.509 certificate anomalies—that let defenders isolate banking trojan beacons reliably.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Why Encrypted C2 Still Leaks Metadata

TLS encrypts application data *after* the handshake completes, meaning the initial `ClientHello`, `ServerHello`, and `Certificate` messages remain visible in TLS 1.2 (and `ClientHello` remains cleartext in TLS 1.3 unless Encrypted Client Hello is deployed). Banking trojans such as TrickBot, Dridex, and Gozi frequently stand up short-lived C2 listeners with auto-generated self-signed certificates, non-browser TLS stacks (OpenSSL, Go `crypto/tls`, Schannel, or raw WinHTTP), and direct-to-IP connections lacking valid DNS resolution.

Start by enumerating every TLS `ClientHello` and `Certificate` frame in the PCAP to separate normal browser traffic from outliers:

```bash
# List ClientHello SNI values, destination IPs, and ports
tshark -r bankingtroubles.pcapng -Y "tls.handshake.type == 1" \
  -T fields -e frame.number -e tcp.stream -e ip.src -e ip.dst -e tcp.dstport \
  -e tls.handshake.extensions_server_name

# Inspect X.509 Subject, Issuer, and Validity timestamps from Server Certificate messages
tshark -r bankingtroubles.pcapng -Y "tls.handshake.type == 11" \
  -T fields -e tcp.stream -e ip.src -e x509sat.printableString -e x509af.utcTime
```

Pay close attention to empty SNI fields (`tls.handshake.extensions_server_name` missing) or connections over non-standard ports (`4433`, `8443`, `9001`). Legitimate HTTPS clients almost always send an SNI hostname matching a preceding DNS `A`/`AAAA` query; malware connecting to hardcoded IPv4 C2 addresses often omits SNI entirely or spoofs an unrelated domain.

---

## 2. Surfacing Self-Signed & Anomalous X.509 Certificates

When a threat actor spins up an ephemeral C2 server, they rarely provision valid ACME/Let's Encrypt certificates for every burner IP. Instead, you see self-signed certificates where `Issuer == Subject`, boilerplate OpenSSL defaults (`O=Internet Widgits Pty Ltd`, `O=Default Company Ltd`), randomly generated common names (`CN=kjsd82a`), or unusually short/long validity windows.

Dump the suspect certificate DER bytes from the stream and inspect them directly with `openssl`:

```bash
# Extract the first certificate from stream 27 via tshark hex dump and parse with openssl
tshark -r bankingtroubles.pcapng -Y "tcp.stream == 27 && tls.handshake.certificate" \
  -T fields -e tls.handshake.certificate | tr -d ':\n' | xxd -r -p > /tmp/c2_cert.der

openssl x509 -inform DER -in /tmp/c2_cert.der -noout -text -fingerprint -sha256
```

Look at a typical malicious self-signed artifact surfaced during triage:

```text
Certificate:
    Data:
        Version: 3 (0x2)
        Serial Number: 01:a4:9c:7e:2b:10:88:41
        Signature Algorithm: sha256WithRSAEncryption
        Issuer: C=XX, ST=None, L=None, O=Default Company Ltd, CN=localhost
        Validity
            Not Before: Jan 14 03:12:00 2026 GMT
            Not After : Feb 13 03:12:00 2026 GMT
        Subject: C=XX, ST=None, L=None, O=Default Company Ltd, CN=localhost
    X509v3 extensions:
        X509v3 Basic Constraints: critical
            CA:TRUE
```

Three red flags jump out immediately: identical `Issuer` and `Subject` fields (`CN=localhost` with default `XX`/`Default Company Ltd`), a 30-day validity window, and `CA:TRUE` on a leaf endpoint certificate.

---

## 3. Computing JA3 Fingerprints & Detecting SNI Mismatches

While certificates identify the *server*, **JA3** fingerprints identify the *client* TLS stack before encryption begins. JA3 concatenates five fields from the `ClientHello`—`TLSVersion,Ciphers,Extensions,EllipticCurves,EllipticCurvePointFormats`—joining values with `-` and fields with `,`, stripping GREASE values (`0x?a?a`), and taking the MD5 hash. Because a banking trojan compiled with a specific TLS library emits a consistent JA3 across every infected workstation, JA3 clustering quickly isolates C2 processes even when IPs rotate.

The Python helper below parses `tshark -T json` output for `ClientHello` handshakes, strips GREASE values, computes the JA3 string and hash, and flags connections missing an SNI extension:

```python
import hashlib
import json
import subprocess

GREASE = {
    0x0A0A, 0x1A1A, 0x2A2A, 0x3A3A, 0x4A4A, 0x5A5A, 0x6A6A, 0x7A7A,
    0x8A8A, 0x9A9A, 0xAAAA, 0xBABA, 0xCACA, 0xDADA, 0xEAEA, 0xFAFA,
}

def to_clean_ints(raw_vals) -> list[str]:
    if not raw_vals:
        return []
    items = raw_vals if isinstance(raw_vals, list) else [raw_vals]
    out = []
    for item in items:
        val = int(item, 16) if str(item).startswith("0x") else int(item)
        if val not in GREASE:
            out.append(str(val))
    return out

def analyze_ja3(pcap_path: str) -> None:
    cmd = ["tshark", "-r", pcap_path, "-Y", "tls.handshake.type == 1", "-T", "json"]
    packets = json.loads(subprocess.check_output(cmd, text=True))

    for pkt in packets:
        layers = pkt["_source"]["layers"]
        ip_dst = layers.get("ip", {}).get("ip.dst", "?")
        tls = layers.get("tls", {}).get("tls.record", {}).get("tls.handshake", {})
        if not isinstance(tls, dict):
            continue

        ver = str(int(tls.get("tls.handshake.version", "0x0"), 16))
        ciphers = "-".join(to_clean_ints(tls.get("tls.handshake.ciphersuite")))
        exts = "-".join(to_clean_ints(tls.get("tls.handshake.extension.type")))
        groups = "-".join(to_clean_ints(tls.get("tls.handshake.extensions_supported_group")))
        ec_pf = "-".join(to_clean_ints(tls.get("tls.handshake.extensions_ec_point_format")))
        sni = tls.get("tls.handshake.extensions_server_name", "<NO_SNI>")

        ja3_str = f"{ver},{ciphers},{exts},{groups},{ec_pf}"
        ja3_hash = hashlib.md5(ja3_str.encode()).hexdigest()
        flag = " [ANOMALY: NO_SNI]" if sni == "<NO_SNI>" else ""
        print(f"dst={ip_dst:15} sni={sni:24} ja3={ja3_hash}{flag}")

if __name__ == "__main__":
    analyze_ja3("bankingtroubles.pcapng")
```

Note that modern **JA4** improves on JA3 by sorting extensions to resist Chrome/Firefox extension-order randomization and encoding ALPN/SNI presence (`t`/`d` for domain vs `i` for raw IP) right in the fingerprint prefix.

---

## 4. Operationalizing in Zeek & Suricata

Once your PCAP triage surfaces a suspicious JA3 hash and self-signed certificate pattern, promote those findings into continuous NSM detections. Zeek logs TLS metadata cleanly in `ssl.log` (with `ja3`, `server_name`, and `validation_status`), while Suricata can alert inline on unverified self-signed handshakes paired with missing SNI:

```text
alert tls $HOME_NET any -> $EXTERNAL_NET any (
    msg:"ET HUNTING Suspicious TLS Direct-to-IP Self-Signed C2 Handshake";
    flow:established,to_server;
    tls.sni; content:!""; bsize:0;
    ja3.hash; content:"e7d705a3286e19ea42f587b344ee6865";
    classtype:trojan-activity; sid:9004102; rev:1;
)
```

---

## 5. Blue-Team Hardening Checklist

- **Correlate DNS with TLS SNI:** Alert whenever an outbound TLS session targets an IP that had no prior DNS resolution (`No-DNS TLS`) or whose SNI fails to match the certificate SAN.
- **Hunt self-signed external certs:** Legitimate SaaS endpoints rarely serve `Issuer == Subject` certificates to workstations; flag them unless allowlisted for internal lab appliances.
- **Adopt JA4 alongside JA3:** Modern browsers randomize TLS extension order, which fragments JA3 hashes; JA4 normalizes extension ordering for higher-fidelity client clustering.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
