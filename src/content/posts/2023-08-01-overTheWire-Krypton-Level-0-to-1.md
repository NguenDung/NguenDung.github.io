---
title: "OverTheWire Krypton — Level 0 → 1"
description: "A step by step tutorial for OverTheWire Krypton Level 0 → 1."
pubDate: "2023-09-02"
slug: "overTheWire-Krypton-Level-0-to-1"
category: "Crypto"
series: "krypton"
seriesOrder: 1
difficulty: "Beginner"
tags: ["overthewire", "crypto", "encoding", "ssh"]
officialUrl: "https://overthewire.org/wargames/krypton/krypton0.html"
comments: true
readingTime: 4
---

## Task

![Task placeholder](/assets/images/krypton/level-0-to-1/task.jpg)

The challenge text gives you a **Base64-encoded string**:

```
S1JZUFRPTklTR1JFQVQ=
```

Your job is to decode this to recover the SSH password for the **`krypton1`** user. Unlike later levels that introduce cryptographic keys and Linux file-permission boundaries, Level 0 focuses on separating **data representation** from **encryption** before you even open a remote shell.

## Encoding vs. Encryption: How Base64 Packs Bits

* **Base64 is an encoding scheme, not encryption.** Anyone who knows the public specification (<a href="https://datatracker.ietf.org/doc/html/rfc4648" target="_blank" rel="noopener">RFC 4648</a>) can reverse it without a secret key. By Kerckhoffs's principle, a system whose security depends on hiding the algorithm fails the moment someone recognizes the format.
* **Why Base64 exists:** Legacy transport protocols (such as early SMTP email bodies, MIME attachments, and text-only headers) were designed for 7-bit printable ASCII and could corrupt raw `0x00`–`0xFF` bytes or control characters (`0x0A`, `0x0D`, `0x00`). Base64 maps arbitrary binary data onto a safe 64-character printable subset: `A–Z` (`0–25`), `a–z` (`26–51`), `0–9` (`52–61`), `+` (`62`), and `/` (`63`), with `=` used strictly for alignment padding.
* **Bit-packing math (`3 bytes → 4 characters`):** Because $2^6 = 64$, each Base64 character carries **6 bits** of payload. Since raw bytes are 8 bits wide and $\text{lcm}(8, 6) = 24$, encoders group every **3 input bytes (24 bits)** into **4 output symbols (4 × 6 = 24 bits)**. That fixed 3:4 ratio explains why Base64 always inflates data size by roughly **33%**.

Here is how the first three ASCII bytes of the decoded password (`K`, `R`, `Y`) pack into the first four Base64 characters (`S`, `1`, `J`, `Z`):

```text
Input ASCII:     'K' (0x4B)     'R' (0x52)     'Y' (0x59)
8-bit binary:    01001011       01010010       01011001
                 └──────┬──────┘└──────┬──────┘└──────┬──────┘
24-bit stream:   010010 110101 001001 011001
6-bit indices:     18     53      9     25
Base64 output:    'S'    '1'    'J'    'Z'
```

* **What the trailing `=` means:** Because `KRYPTONISGREAT` is **14 bytes** long ($14 \bmod 3 = 2$), the final block contains only two bytes (`A` = `0x41`, `T` = `0x54`, or 16 bits). The encoder appends two zero bits to form three 6-bit groups (`Q`, `V`, `Q`) and adds a single `=` character to tell the decoder that the last 24-bit quantum was short by one byte. (A 1-byte remainder produces two `=` characters.)

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Base64" target="_blank" rel="noopener">Base64 on Wikipedia</a>

## Solution

When you pipe `echo` into `base64 -d`, the shell creates an anonymous kernel pipe: `echo` writes the ASCII characters plus a trailing newline (`0x0A`) to file descriptor `1` (`stdout`), and `base64` reads those bytes from file descriptor `0` (`stdin`). GNU `base64` ignores line breaks in Base64 input by default, decodes the 6-bit indices back into 8-bit ASCII bytes, and prints the result to your terminal.

2. **Decode with base64**

   ```bash
   echo S1JZUFRPTklTR1JFQVQ= | base64 -d
   ```

   Output:

   ```
   KRYPTONISGREAT
   ```

   ![decode placeholder](/assets/images/krypton/level-0-to-1/decode.jpg)

   Notice that `base64 -d` writes the raw decoded bytes without appending a newline of its own—which is why your shell prompt may appear immediately after `KRYPTONISGREAT` on the same line depending on your terminal setup.

3. **Log into the next level**

   ```bash
   ssh krypton1@krypton.labs.overthewire.org -p 2231
   # password: KRYPTONISGREAT
   ```

   SSH connects on the wargame's non-standard port (`2231` instead of `22`) and encrypts the entire transport session—key exchange, password authentication, and interactive PTY—so the credential is never sent in cleartext over the wire.

### Companion Check with Python & Hex Inspection

If you want to verify byte boundaries explicitly without relying on shell newlines, Python's standard library `base64` module or `xxd` makes a quick cross-check:

```bash
printf '%s' 'S1JZUFRPTklTR1JFQVQ=' | base64 -d | xxd
python3 -c "import base64; print(base64.b64decode('S1JZUFRPTklTR1JFQVQ=').decode())"
```

Using `printf '%s'` avoids emitting a trailing `\n` (`0x0A`), and piping through `xxd` confirms there are no hidden carriage returns or non-printable bytes tucked inside the decoded output.

## Password

```
KRYPTONISGREAT
```

**Troubleshooting**

* **`invalid option`** → On macOS (BSD `base64`), use `base64 -D` instead of GNU's `-d`.
* **`base64: invalid input`** → Check for accidental spaces, missing `=` padding, or URL-safe Base64 variants (`-` and `_` instead of `+` and `/`, which require `tr '-_' '+/'` or Python's `urlsafe_b64decode`).
* **Output looks wrong** → Ensure you copied the string without extra spaces/newlines, and avoid pasting trailing whitespace into the SSH prompt.
* **`Permission denied`** → Verify both the username (`krypton1`, not `krypton0`) and the port (`-p 2231`), then paste the decoded string exactly as password.

## Hardening Note: Encoding Is Never Confidentiality

In real production systems, Base64 shows up everywhere—JWT headers/payloads, HTTP `Authorization: Basic` headers, Kubernetes `Secret` YAML manifests, and `.env` blobs. None of those provide secrecy: anyone with read access to the YAML, log line, or packet capture decodes them in one command.

* **Transport vs. storage:** HTTP Basic Auth only becomes safe on the wire when wrapped in TLS (HTTPS), and even then short-lived bearer tokens or OAuth/OIDC credentials are preferred.
* **Secrets at rest:** Storing passwords or API keys Base64-encoded in config files gives zero protection against repository leaks or local file-read bugs. Real applications hash user passwords with memory-hard KDFs (`Argon2id` or `scrypt`) and protect symmetric secrets with authenticated encryption (AEAD, such as AES-GCM or ChaCha20-Poly1305) backed by an OS keystore or KMS.

---

**Congrats 🎉** You solved **Krypton Level 0 → 1** by decoding a Base64 string — welcome to **krypton1**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

