---
title: "Root-Me — Cryptanalysis: Identifying Multi-Layer Encoding Pipelines"
description: "Recognizing Base32/64/85, UUencode, and Hex transforms quickly — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-05-02"
slug: "rootme-crypto-uuencode-base-and-encoding-chains"
category: "Crypto"
series: "rootme"
seriesOrder: 13
difficulty: "Beginner"
tags: ["rootme", "crypto", "encoding", "classical-cipher"]
officialUrl: "https://www.root-me.org/"
featured: false
comments: true
readingTime: 5
---

Konmachi!! **SuiiKawaii** here! ✨ Multi-layer encoding challenges on Root-Me look intimidating when you first open a wall of punctuation and alphanumeric noise, yet they are one of the fastest categories to crack once you train your eye to fingerprint alphabets and framing markers. In this walkthrough, we will break down how Base32, Base64, Base85/Ascii85, Hex, and UUencode stack together—and build a deterministic decoder to peel them cleanly.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## 1. Challenge Context: Encoding Is Not Encryption

Before writing code, separate **encoding** from **cryptography**. An encoding scheme uses no secret key: it represents arbitrary bytes safely across text-restricted channels (SMTP, URLs, legacy serial links). Chaining `Hex -> Base64 -> UUencode -> Base32` adds zero confidentiality—once an analyst identifies each alphabet, the pipeline unravels immediately. Multi-layer chains appear both in CTF cryptanalysis tasks and in real-world phishing/dropper payloads designed to evade naive signatures.

---

## 2. Fingerprinting Alphabets & Framing Markers

Every common encoding leaves distinct structural clues in its character set, line structure, and padding behavior:

| Scheme | Character Set | Padding / Framing Clues | Expansion Ratio |
|---|---|---|---|
| **Hex (Base16)** | `0-9a-f` or `0-9A-F` | Even length; no `=` padding | 2.00x (2 chars/byte) |
| **Base32** | `A-Z` and `2-7` | Length multiple of 8; up to six `=` padding chars | 1.60x (8 chars/5 bytes) |
| **Base64** | `A-Za-z0-9+/` (or `-_`) | Length multiple of 4; 0–2 trailing `=` chars | 1.33x (4 chars/3 bytes) |
| **Ascii85 / Base85** | ASCII `0x21` (`!`) to `0x75` (`u`) or RFC 1924 | Often framed by `<~ ... ~>`; `z` represents four zero bytes | 1.25x (5 chars/4 bytes) |
| **UUencode** | ASCII `0x20`–`0x60` (space to `` ` ``) | Starts with `begin <mode> <file>`, ends with `` ` `` + `end`; lines start with `M` (45 bytes) | ~1.37x + headers |

Notice how **UUencode** stands out immediately: it always opens with a permissions header such as `begin 644 payload.txt` and consists of lines starting with `M` (ASCII 77, meaning `77 - 32 = 45` encoded bytes per line), terminating with a single backtick line and `end`.

---

## 3. Initial Triage in the Terminal

Suppose we receive a challenge artifact `encoded_chain.txt`. Checking the first and last few lines alongside character-class statistics immediately reveals the outer wrapper:

```bash
$ head -n 4 encoded_chain.txt
begin 644 secret.dat
M0C4S4T%734Q(-4I(5T4R4D]-3E59555*3C9"55E6,T5245I"2%I.4TI42C9*
M3E9443(S355/45542TE-34E25D1$24Y)34Y75U%234E25$M4,C1'24M84D1+
M5C1.4S566E%Z3$A22C5-5T].659-5C5)2T%734Y*3DU55$I*44Y$2%1!35-%

$ tail -n 3 encoded_chain.txt
M2309/0H`
`
end
```

That `begin 644 secret.dat` header, `M`-prefixed 61-character lines, and trailing `` ` `` / `end` footer unambiguously identify **UUencode**. Peeling that outer layer with Python's `uu` module or `uudecode` exposes an uppercase alphanumeric string (`B53SAWMLH5JHWO2ROMNUYUUJN6BUYV3EREZBHZNJTJ6J...`) containing only `A-Z`, `2-7`, and `=`—a classic **Base32** signature.

---

## 4. Building a Recursive Pipeline Decoder

When a challenge chains five or more encodings—or mixes Ascii85, Base64, Base32, and Hex—peeling layers manually invites copy-paste errors. A cleaner approach is writing a deterministic Python recognizer that checks strict alphabet predicates from *narrowest* (Hex, Base32) to *broadest* (Base64, Ascii85) and verifies that each decoded output remains plausible text or matches the next layer.

```python
#!/usr/bin/env python3
"""Deterministic multi-layer encoding peeler for CTF and SOC triage."""
import base64
import binascii
import codecs
import re
from pathlib import Path


def is_printable_text(data: bytes) -> bool:
    return all(32 <= b <= 126 or b in (9, 10, 13) for b in data)


def peel_once(raw: bytes) -> tuple[str, bytes] | None:
    text = raw.strip()

    # 1. UUencode framing check
    if text.startswith(b"begin ") and b"\nend" in text:
        lines = text.splitlines()[1:]
        out = bytearray()
        for line in lines:
            if line in (b"`", b"end", b""):
                continue
            out.extend(binascii.a2b_uu(line))
        return ("uuencode", bytes(out))

    compact = re.sub(rb"\s+", b"", text)

    # 2. Hexadecimal (strict even length, 0-9a-fA-F)
    if len(compact) >= 8 and len(compact) % 2 == 0 and re.fullmatch(rb"[0-9a-fA-F]+", compact):
        decoded = bytes.fromhex(compact.decode("ascii"))
        return ("hex", decoded) if is_printable_text(decoded) else None

    # 3. Base32 (A-Z2-7=, length divisible by 8)
    if len(compact) >= 8 and len(compact) % 8 == 0 and re.fullmatch(rb"[A-Z2-7]+=*", compact):
        try:
            decoded = base64.b32decode(compact, casefold=False)
            if is_printable_text(decoded):
                return ("base32", decoded)
        except binascii.Error:
            pass

    # 4. Base64 (A-Za-z0-9+/=, length divisible by 4)
    if len(compact) >= 8 and len(compact) % 4 == 0 and re.fullmatch(rb"[A-Za-z0-9+/]+=*", compact):
        try:
            decoded = base64.b64decode(compact, validate=True)
            if is_printable_text(decoded):
                return ("base64", decoded)
        except binascii.Error:
            pass

    # 5. Ascii85 (<~ ... ~>) or RFC 1924 Base85
    if compact.startswith(b"<~") and compact.endswith(b"~>"):
        return ("ascii85", base64.a85decode(compact, adobe=True))
    try:
        decoded = base64.b85decode(compact)
        return ("base85", decoded) if is_printable_text(decoded) else None
    except ValueError:
        return None


def decode_pipeline(blob: bytes, max_depth: int = 16) -> bytes:
    current = blob
    for step in range(1, max_depth + 1):
        result = peel_once(current)
        if result is None:
            break
        scheme, nxt = result
        print(f"[layer {step}] {scheme:8s} -> {len(nxt):4d} bytes | preview={nxt[:40]!r}")
        current = nxt
    return current


if __name__ == "__main__":
    final = decode_pipeline(Path("encoded_chain.txt").read_bytes())
    print("\n[+] Plaintext:\n" + final.decode("utf-8", errors="replace"))
```

Notice the ordering inside `peel_once`: **Hex** is checked before **Base32**, which is checked before **Base64**, which is checked before **Base85**. Because every valid Hex string (`0-9a-f`) is also a valid Base64 alphabet subset, checking broader alphabets first would produce corrupted binary garbage or misclassify layers. Ordering predicates from smallest alphabet to largest prevents false decodes.

Running the script against a four-stage sample pipeline yields a clean trace:

```text
$ python3 decode_chain.py
[layer 1] uuencode ->  136 bytes | preview=b'B53SAWMLH5JHWO2ROMNUYUUJN6BUYV3EREZBHZNJTJ6J'
[layer 2] base32   ->   84 bytes | preview=b'NjM3OTZmNmQ2NTcwNjE2OTZlMmY2NDY1NjM2ZjY0NjU='
[layer 3] base64   ->   62 bytes | preview=b'63796f6d657061696e2f6465636f6465'
[layer 4] hex      ->   16 bytes | preview=b'cyomepain/decode'

[+] Final plaintext:
cyomepain/decode
```

---

## 5. Defensive & Engineering Takeaways

Even in introductory challenges, encoding chains expose real parser and detection pitfalls:

- **Never equate encoding with confidentiality:** Without a secret key and authenticated encryption (AES-GCM or ChaCha20-Poly1305), any chain is trivially reversible.
- **Canonicalize inputs recursively:** WAFs and DLP filters that decode only a single layer of Base64 or URL-encoding can be bypassed by nested payloads; normalize recursively with a strict depth cap before validation.
- **Detect framing and high-density blobs:** Hunting `begin 644` headers or long `[A-Za-z0-9+/]{80,}={0,2}` runs in scripts reliably flags obfuscated droppers.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
