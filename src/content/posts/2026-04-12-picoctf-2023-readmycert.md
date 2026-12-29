---
title: "picoCTF 2023 — ReadMyCert"
description: "PKI forensics walkthrough for picoCTF 2023 ReadMyCert: decoding a PEM Certificate Signing Request (.csr) with OpenSSL to read the Subject Common Name."
pubDate: "2026-04-23"
slug: "picoctf-2023-readmycert"
category: "Forensics"
series: "picoctf"
seriesOrder: 32
difficulty: "Beginner"
tags: ["picoctf", "crypto", "forensics", "networking"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2023 — ReadMyCert

Halloo **SuiiKawaii** dessu!! Ever audited an SSL/TLS Certificate Signing Request? **picoCTF 2023 — ReadMyCert** is a crisp 1-command OpenSSL check!

![Suisei](/assets/images/homelab/Suiw.gif)

## Task

You download `readmycert.csr` — a PEM-encoded X.509 Certificate Signing Request — and need to inspect its metadata fields.

---

## A little bit of Theory

- A `.csr` file stores Base64-encoded ASN.1 DER data containing the applicant's **Subject** (`CN` Common Name, `O` Organization, `C` Country) and public key.
- `openssl req -in file.csr -noout -text` parses the ASN.1 fields into clean human-readable output.

---

## Solution

```bash
openssl req -in readmycert.csr -noout -text | grep -i "Subject:"
# Subject: CN = picoCTF{read_mycert_...}
```

---

## Troubleshooting & Defense

- Notice the difference in OpenSSL subcommands: use `openssl req` for `.csr` requests and `openssl x509` for signed `.crt`/`.pem` certificates!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
