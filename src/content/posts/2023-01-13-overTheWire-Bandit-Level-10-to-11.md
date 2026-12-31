---
title: "OverTheWire Bandit — Level 10 → 11"
description: "A step by step tutorial for OverTheWire Bandit Level 10 → 11."
pubDate: "2023-04-12"
slug: "overTheWire-Bandit-Level-10-to-11"
category: "Linux"
series: "bandit"
seriesOrder: 11
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "encoding", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit11.html"
comments: true
readingTime: 4
---

## Login

Log in as **bandit10** using the password you just obtained from Level 9 → 10.

```bash
ssh bandit10@bandit.labs.overthewire.org -p 2220
# password: FGUW5ilLVJrxX9kMYMmlN4MgbpfMiqey
```

> Why? Each Bandit level is a separate UNIX user. To solve 10 → 11, you must be the `bandit10` user.

## Task

![Task](/assets/images/bandit/level-10-to-11/task.jpg)

The password for the next level is stored in **`data.txt`**, which contains **Base64-encoded** data.

## Under the Hood: 24-Bit Packing & Base64

Base64 exists for transport, not secrecy. Historically, mail relays (SMTP) and text protocols choked on arbitrary 8-bit binary bytes—null bytes (`0x00`), control characters, or high-bit bytes (`> 0x7f`) got stripped or mangled in transit. Base64 solves that by packing raw bytes into a safe 64-character printable alphabet (`A`–`Z`, `a`–`z`, `0`–`9`, `+`, `/`).

Here is the exact bit math:
* 3 raw bytes = `3 × 8 = 24` bits.
* Split those 24 bits into four 6-bit chunks (`4 × 6 = 24` bits). Because $2^6 = 64$, each 6-bit value indexes cleanly into one of the 64 Base64 characters.
* That `3 → 4` expansion means Base64 always inflates data size by roughly **33%** (`4/3`).
* When the input byte count isn't divisible by 3, trailing zero bits fill the last partial 6-bit group, and `=` characters pad the output to a 4-character boundary (`==` when 1 byte remained, `=` when 2 bytes remained).

```text
ASCII bytes:    'T' (0x54)      'h' (0x68)      'e' (0x65)
Binary (8-bit):  01010100        01101000        01100101
Re-sliced (6b):  010101 | 000110 | 100001 | 100101
Decimal index:     21   |    6   |   33   |   37
Base64 chars:     'V'   |   'G'  |   'h'  |   'l'
```

On Linux, GNU coreutils provides `base64`:
* **Decode:** `base64 -d FILE`
* **Encode:** `base64 FILE` (wraps lines at 76 characters by default; pass `-w 0` for single-line output)

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Base64" target="_blank" rel="noopener">Base64 — Wikipedia</a>
* <a href="https://www.gnu.org/software/coreutils/manual/html_node/base64-invocation.html" target="_blank" rel="noopener">GNU coreutils: `base64`</a>

## Solution

1. **Confirm the file is present**

   ```bash
   ls -l
   ```

   *Why?* Sanity check that `data.txt` exists and is readable in your home directory.

![ls data.txt](/assets/images/bandit/level-10-to-11/file.jpg)

2. **(Optional) Peek at the data — looks Base64**

   ```bash
   head -c 80 data.txt
   ```

   *Why?* Base64 has no binary magic header (`file data.txt` will just report `ASCII text`), so visual inspection is the fastest tell: characters limited to `A–Z`, `a–z`, `0–9`, `+`, `/`, and often one or two `=` padding signs at the very end.

![sample](/assets/images/bandit/level-10-to-11/head.jpg)

3. **Decode the file with `base64 -d`**

   ```bash
   base64 -d data.txt
   ```

   *Why?* Reverses the 6-bit packing back into 8-bit bytes and writes the decoded plaintext to stdout.

![decode](/assets/images/bandit/level-10-to-11/succes.jpg)

4. **Copy the password** (no extra spaces/newlines).

5. **Log into the next level (bandit11)**

   ```bash
   exit
   ssh bandit11@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

## Alternative Decoders & Common Traps

You aren't tied to GNU `base64`. Both `openssl` and Python decode Base64 directly:

```bash
# OpenSSL (note: expects newline-terminated or -A for single-line input)
openssl enc -base64 -d -A -in data.txt

# Python (handles arbitrary whitespace safely)
python3 -c "import base64; print(base64.b64decode(open('data.txt','rb').read()).decode())"
```

Watch out for **Base64url** (RFC 4648 §5) in real-world web and API work—JWTs, OAuth tokens, and URL parameters swap `+` and `/` for `-` and `_`, and frequently strip `=` padding so strings survive URLs unescaped without percent-encoding. Standard `base64 -d` will reject `-` and `_` with `invalid input` unless you translate them back first (`tr '-_' '+/'`) and restore trailing `=` padding when the length isn't a multiple of four.

Another subtle detail: `base64` wraps encoded output at 76 characters by default to fit legacy email line limits, and `base64 -d` silently skips those newlines. If you copy a Base64 string from a web terminal or browser DevTools where a hidden space or non-breaking space snuck in, strict decoders fail—checking with `cat -A data.txt` quickly exposes stray whitespace or `\r\n` endings.

## Password

> This is the password shown in my run; if yours differs, copy the one from your own terminal output.

```
dtR173fZKb0RRsDFSGsg2RWnpNVj3qRr
```

**Troubleshooting**

* `base64: invalid input` → File may have stray spaces, CRLF line endings, or non-Base64 characters; try `base64 --ignore-garbage -d data.txt` (or `-i` on GNU systems).
* Empty/garbled output? → Ensure you didn't accidentally decode twice or copy shell prompt text; re-run `base64 -d data.txt`.
* Still unsure it's Base64? → `file data.txt` only sees `ASCII text` because Base64 is pure text encoding—decoding and checking whether the resulting bytes make sense (e.g., `base64 -d data.txt | file -`) is the real test.

## Why This Matters in Production

Encoding is **not** encryption—anyone with a terminal or browser console can reverse Base64 in milliseconds because there is no secret key. Yet teams still treat Base64 as a hiding layer all the time:

* **HTTP Basic Auth** sends `Authorization: Basic <base64(user:pass)>` in plaintext-equivalent form; without TLS it's trivially sniffed, and logging raw `Authorization` headers leaks credentials straight into log aggregators.
* **Kubernetes `Secret` manifests** store `data:` values Base64-encoded purely to support binary blobs inside YAML/JSON. Anyone with `kubectl get secret -o yaml` reads them verbatim unless RBAC, etcd encryption-at-rest, and external secret stores (Vault, KMS) are enforced.
* **JWT payloads** are just Base64url-encoded JSON. Anyone holding the token can decode every claim without touching the signing key.

Use Base64 as a serialization wrapper only—for actual confidentiality, pair it with authenticated encryption like AES-GCM or ChaCha20-Poly1305.

---

**Congrats 🎉** You decoded the Base64 message and can now play as **bandit11**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
