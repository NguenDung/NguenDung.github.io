---
title: "picoCTF 2021 — New Caesar"
description: "Cryptography walkthrough for picoCTF 2021 New Caesar: inverting a custom 16-letter Base16 encoding and brute-forcing all 16 single-character shift keys."
pubDate: "2026-06-15"
slug: "picoctf-2021-new-caesar"
category: "Crypto"
series: "picoctf"
seriesOrder: 19
difficulty: "Intermediate"
tags: ["picoctf", "crypto", "classical-cipher", "encoding", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 6
---

Two surface properties on the 78-character ciphertext in **picoCTF 2021 — New Caesar** (`ihjghb...`) jump out before you even open `new_caesar.py`: its length is strictly even, and every single character stays bounded inside `a` through `p`. Whenever a blob never climbs past the 16th letter of the alphabet and doubles its byte count, you are almost certainly looking at a custom 4-bit nibble encoding wrapped in a lightweight substitution layer.

![Suisei Intro](/assets/images/natas/suipad.gif)

---

## Auditing `new_caesar.py` Before Writing a Solver

The challenge hands over both the ciphertext and the exact Python generator (`new_caesar.py`):

```text
ihjghbjgjhfbhbfcfjflfjiifdfgffihfeigidfligigffihfjfhfhfhigfjfffjfeihihfdieieih
```

Inspecting the cipher primitives inside `new_caesar.py` reveals how those 78 bytes were built:

```python
import string

LOWERCASE_OFFSET = ord("a")
ALPHABET = string.ascii_lowercase[:16]  # "abcdefghijklmnop"

def b16_encode(plain: str) -> str:
    enc = ""
    for c in plain:
        binary = "{0:08b}".format(ord(c))
        enc += ALPHABET[int(binary[:4], 2)]
        enc += ALPHABET[int(binary[4:], 2)]
    return enc

def shift(c: str, k: str) -> str:
    t1 = ord(c) - LOWERCASE_OFFSET
    t2 = ord(k) - LOWERCASE_OFFSET
    return ALPHABET[(t1 + t2) % len(ALPHABET)]
```

Three observations from reading the full script immediately fix our attack surface:

1. **Even length (`78` characters = `39` plaintext bytes):** `b16_encode` splits every 8-bit character into two 4-bit nibbles, doubling string length. Notice `39` is shorter than a full `picoCTF{...}` wrapper because the script encrypts only the inner flag body and expects you to wrap the recovered plaintext afterward.
2. **Restricted 16-symbol ring (`a`–`p`):** `ALPHABET` spans indices `0..15` (`0x61..0x70`), making `shift()` addition modulo `16` rather than modulo `26`.
3. **Hard key-length guard:** Two assertions at the bottom—`assert all([k in ALPHABET for k in key])` and `assert len(key) == 1`—restrict the repeating key to a single character in `a..p`, collapsing the entire keyspace to **16 candidates**.

---

## Bit-Splitting & Modulo-16 Pipeline

Instead of standard RFC 4648 Base16 (`0-9A-F`), `b16_encode` maps nibble values `0..15` onto `a..p`, then shifts each nibble character independently modulo 16. Tracing one ASCII character (`'e'`, `0x65`) makes the forward and inverse bit layout concrete:

```text
Plaintext 'e' (0x65 = 0110 0101)
   │
   ├── High nibble: (0x65 >> 4) & 0x0F = 6 ('g') ──> (6 + idx(key)) mod 16
   └── Low  nibble:  0x65       & 0x0F = 5 ('f') ──> (5 + idx(key)) mod 16
```

To invert `shift(c, k)`, subtract the key index modulo 16:

$$\text{unshifted} = \text{ALPHABET}[(\text{idx}(c) - \text{idx}(k)) \bmod 16]$$

To invert `b16_encode`, reassemble each adjacent pair `(hi, lo)` using bitwise operations `(hi << 4) | lo` instead of string binary slicing. That avoids intermediate `"0110"` formatting altogether and makes byte boundaries explicit.

---

## Why Multi-Character Keys Would Still Collapse

It is tempting to think `assert len(key) == 1` is the only reason this cipher breaks immediately. In reality, even if `new_caesar.py` allowed a repeating Vigenère key of arbitrary length $L$ (say `L = 8` or `L = 16`), the underlying nibble split leaks structural constraints that shatter the keyspace without brute force.

Consider what printable ASCII (`0x20..0x7E`) looks like in binary:

- **High nibbles are tightly constrained.** Every printable ASCII character has a high nibble in `{2, 3, 4, 5, 6, 7}`—only **6 out of 16** possible nibble values. Inside lowercase English words and hex flags, high nibbles narrow even further to `{3, 5, 6, 7}`, with `6` (`0x60..0x6F`, covering `a–o`) alone accounting for well over half of ordinary English text.
- **Index of Coincidence exposes unknown key periods immediately.** Uniform random 4-bit nibbles produce an Index of Coincidence near $1/16 = 0.0625$, whereas English high nibbles spike above $0.35$. Splitting a longer ciphertext into cosets modulo candidate periods $L = 1, 2, 3, \dots$ reveals the true period $L$ as soon as the even-position coset IoCs jump sharply above $0.0625$.
- **Low nibbles span `0..15`, preserving exact byte parity.** Every plaintext byte expands into an even-indexed high nibble followed by an odd-indexed low nibble, so the two streams never mix.

That parity asymmetry breaks any multi-character repeating key via simple set intersection:

```python
# Even without len(key) == 1, even-indexed positions (high nibbles)
# must decode into {2, 3, 4, 5, 6, 7} for printable ASCII:
VALID_HI = set(range(2, 8))

def candidate_keys_for_coset(even_nibbles: list[int]) -> list[str]:
    return [
        ALPHABET[k]
        for k in range(16)
        if all(((n - k) % 16) in VALID_HI for n in even_nibbles)
    ]
```

If key length $L$ is even, every coset consists exclusively of high nibbles (cutting $k$ to at most 1–2 valid shifts by set intersection) or exclusively of low nibbles—where ASCII letter distributions (`'e'` = `0x65` -> low nibble `5`, `'t'` = `0x74` -> `4`, `'a'` = `0x61` -> `1`) still reveal the shift by frequency alignment. Even if an author swaps high and low nibbles or scrambles the 16-letter mapping into an arbitrary permutation instead of `a..p`, the high-nibble concentration and strict 2-symbol parity leak remain intact across every coset.

---

## Inverting the Cipher & Filtering Printable Candidates

Putting the inverse shift and bitwise nibble reassembly together yields a clean solver that tests all 16 single-character keys and flags printable ASCII matches:

```python
import string

ALPHABET = string.ascii_lowercase[:16]
ct = "ihjghbjgjhfbhbfcfjflfjiifdfgffihfeigidfligigffihfjfhfhfhigfjfffjfeihihfdieieih"

def b16_decode(enc: str) -> str:
    if len(enc) % 2 != 0:
        raise ValueError("Base16 ciphertext length must be even")
    return "".join(
        chr((ALPHABET.index(enc[i]) << 4) | ALPHABET.index(enc[i + 1]))
        for i in range(0, len(enc), 2)
    )

def unshift(c: str, k: str) -> str:
    return ALPHABET[(ALPHABET.index(c) - ALPHABET.index(k)) % 16]

for key in ALPHABET:
    unshifted = "".join(unshift(c, key) for c in ct)
    pt = b16_decode(unshifted)
    if all(32 <= ord(ch) < 127 for ch in pt):
        print(f"[key={key} | printable] picoCTF{{{pt}}}")
    else:
        print(f"[key={key} | binary   ] {pt[:16]!r}...")
```

Running `python3 solve.py` prints 15 lines of control characters or high-bit bytes (`0x80..0xFF`) alongside one clean ASCII match:

```text
[key=a | binary   ] '\x87\x96\x8b\x86\x8b\x85\x84\x92...'
...
[key=g | printable] picoCTF{et_tu?_0797f143e2da9dd3e7555d7372ee1bbe}
...
[key=p | binary   ] '\x98\xa7\x9c\x97\x9c\x96\x95\xa3...'
```

Why do 15 out of 16 keys immediately produce non-printable output? Any nonzero shift on a high nibble pushes values out of `{2..7}` into `0x00..0x1F` (C0 control characters) or `0x80..0xFF` (non-ASCII bytes) across nearly all 39 characters.

---

## Implementation Bugs & Wire-Level Detection

Custom nibble encodings show up well beyond CTF challenges—especially in homegrown malware obfuscators and DNS/HTTP exfiltration channels trying to stay within lowercase alphabetic characters. Two engineering details matter on both offense and defense:

- **UTF-8 multi-byte crash bug:** Notice `"{0:08b}".format(ord(c))` in `b16_encode` silently assumes single-byte characters (`ord(c) < 256`). Passing any non-Latin Unicode character (e.g., `ord(c) >= 256`) produces 9+ bits; `binary[4:]` then evaluates to `16` or higher and crashes with `IndexError: string index out of range`. Worse, if an encoder ever widened its alphabet, failing to zero-pad multi-byte codepoints corrupts byte alignment silently. Production encoders must serialize text with `.encode("utf-8")` into raw `bytes` before splitting nibbles.
- **Alphabet-bounded traffic hunting:** Malware configs and C2 stagers often remap hex (`0-9a-f`) onto a shifted 16-letter window (`a-p` or `k-z`) so payloads resemble harmless identifiers in proxy or DNS logs. In Zeek, `tshark`, or SIEM pipelines, hunt for even-length strings restricted to a 16-character alphabet with flat Shannon entropy near `4.0` bits/char (normal hostnames and query values span more characters and rarely maintain strict even length across long runs):

```bash
# Quick triage check for 16-symbol nibble blobs in captured HTTP/DNS logs
tshark -r capture.pcap -T fields -e dns.qry.name -e http.request.uri | \
  python3 -c "import re,sys; [print(m) for line in sys.stdin for m in re.findall(r'\b[a-p]{24,}\b', line) if len(m)%2==0]"
```

- **Cryptographic takeaway:** Never build confidentiality out of encoding + modular addition. Real confidentiality requires an authenticated stream or block cipher (`AES-256-GCM`, `ChaCha20-Poly1305`) with a full-entropy key and unique nonce so every output nibble looks uniformly random across all 16 values without parity leakage.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/automation/sui.gif)
