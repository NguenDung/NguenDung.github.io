---
title: "picoCTF 2022 — Credstuff"
description: "Linux & Crypto triage walkthrough for picoCTF 2022 Credstuff: cross-indexing username/password line numbers with grep & sed and decoding ROT13."
pubDate: "2026-07-23"
slug: "picoctf-2022-credstuff"
category: "Crypto"
series: "picoctf"
seriesOrder: 21
difficulty: "Beginner"
tags: ["picoctf", "crypto", "linux", "bash-cli", "classical-cipher"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 5
---

# picoCTF 2022 — Credstuff

Incident response work rarely starts inside a debugger. More often, someone hands you a tarball from a compromised service and asks whether a specific account appears in the dump before the SOC finishes scoping the blast radius. **picoCTF 2022 — Credstuff** models that exact workflow: an archive named `leak.tar` holding parallel username and password lists, a target handle (`cultiris`), and a small encoding twist hiding inside the recovered credential.

![Suisei](/assets/images/markdown/suii.gif)

## Inspecting Untrusted Archives Before Extraction

Never unpack an unfamiliar archive blind in your home directory. Archives from real breaches—or hostile CTFs—can contain tar-slip paths (`../../.bashrc`), symlinks pointing outside the working tree, or hundreds of loose files that pollute your directory. Listing the table of contents first with `-t` lets you verify relative paths, file sizes, and ownership metadata without touching disk:

```bash
$ tar -tvf leak.tar
drwxr-xr-x 0/0               0 2022-03-16 02:14 leak/
-rw-r--r-- 0/0            4766 2022-03-16 02:14 leak/usernames.txt
-rw-r--r-- 0/0           10234 2022-03-16 02:14 leak/passwords.txt

$ tar --no-same-owner -xf leak.tar && cd leak
$ file usernames.txt passwords.txt && wc -l usernames.txt passwords.txt
usernames.txt: ASCII text
passwords.txt: ASCII text
  500 usernames.txt
  500 passwords.txt
```

Running `file` alongside `wc -l` catches two silent traps before you write a single pipeline. First, Windows-style CRLF (`\r\n`) line endings cause exact-line matches in GNU `grep` to miss because the trailing `\r` stays attached to the token. Second, a UTF-8 Byte Order Mark (`\xef\xbb\xbf`) on line 1 will break a match if your target happens to sit at the top of the file. Both files here are plain LF-delimited ASCII with identical 500-line counts, confirming a 1:1 row mapping.

---

## Streaming Alignment Without Loading Files Into RAM

Because `usernames.txt` and `passwords.txt` share parallel indices, locating `cultiris` reduces to mapping a line number across two flat files:

```text
usernames.txt (line N)              passwords.txt (line N)
+----------------------+            +------------------------------+
| 1:   alice_99        | ---------> | 1:   hunter2                 |
| ...                  |            | ...                          |
| 378: cultiris        | ---------> | 378: cvpbPGS{P7e1S_54I35_71Z3} |
| ...                  |            | ...                          |
| 500: zed_admin       | ---------> | 500: qwerty123               |
+----------------------+            +------------------------------+
```

When grepping flat text dumps, plain `grep cultiris usernames.txt` is dangerously sloppy: it matches substrings like `cultiris_dev` or `mycultiris`, and treats characters like `.` or `+` in email addresses as regex operators. Combining `-n` (emit 1-based line number), `-F` (literal fixed-string comparison), and `-x` (anchor to the entire line) eliminates both classes of false positives:

```bash
$ line=$(grep -nFx "cultiris" usernames.txt | cut -d: -f1)
$ echo "Matched line: $line"
Matched line: 378
$ sed -n "${line}p;${line}q" passwords.txt
cvpbPGS{P7e1S_54I35_71Z3}
```

Notice the `;${line}q` instruction appended to `sed`. On a 500-line challenge file, `sed -n '378p'` finishes instantly either way; on a 40-million-line real breach dump, adding `q` stops `sed` from scanning lines 379 through 40,000,000 after printing the target row. If you want a single-pass alternative without shell variables, `paste` streams both files side-by-side separated by `\t` into `awk`:

```bash
$ paste usernames.txt passwords.txt | awk -F'\t' '$1 == "cultiris" { print $2; exit }'
cvpbPGS{P7e1S_54I35_71Z3}
```

Both patterns run in `O(N)` time and `O(1)` memory—unlike loading two lists into Python dictionaries—and `awk`'s `$1 == "cultiris"` performs strict string equality instead of regex matching. One edge case to watch in production dumps: if duplicate usernames exist (for example, credentials merged from multiple leaks), drop `exit` or pass `rg -nFx` across the whole file so you do not miss newer rotated passwords further down.

---

## Modular Arithmetic Behind ROT13

The recovered value `cvpbPGS{P7e1S_54I35_71Z3}` does not look like a raw password or a standard hash digest (MD5 is 32 hex chars, bcrypt starts with `$2a$`/`$2b$`, Argon2 starts with `$argon2id$`). Instead, the seven characters before `{` preserve exact case and punctuation:

- `c` → `p` (`0x63` → `0x70`, `+13` in lowercase alphabet)
- `v` → `i` (`0x76` → `0x69`, `+13 mod 26`)
- `p` → `c` (`0x70` → `0x63`, `+13 mod 26`)
- `b` → `o` (`0x62` → `0x6f`, `+13`)
- `PGS` → `CTF` (`+13 mod 26` in uppercase alphabet)

Mathematically, Caesar ciphers operate independently inside two 26-element cyclic rings—ASCII `0x41..0x5A` (`A–Z`) and `0x61..0x7A` (`a–z`)—leaving digits (`0x30..0x39`) and braces unchanged:

$$E_k(x) = \text{base} + ((x - \text{base} + k) \bmod 26)$$

Because `13 + 13 = 26 ≡ 0 (mod 26)`, ROT13 is an **involution** ($E_{13}(E_{13}(x)) = x$): encryption and decryption are the identical operation. A common beginner bug when implementing Caesar shifts manually is adding `+13` directly to `ord(ch)` without normalizing by `ord('a')` or `ord('A')`, which pushes letters like `'v'` (`118 + 13 = 131`) outside printable ASCII altogether.

In the shell, `tr` translates character sets in a single byte-lookup pass, or you can sweep all 26 shifts in Python when the rotation offset is unknown:

```bash
$ sed -n "${line}p;${line}q" passwords.txt | tr 'A-Za-z' 'N-ZA-Mn-za-m'
```

```python
def caesar_shift(text: str, shift: int) -> str:
    out = []
    for ch in text:
        if "a" <= ch <= "z":
            out.append(chr((ord(ch) - ord("a") + shift) % 26 + ord("a")))
        elif "A" <= ch <= "Z":
            out.append(chr((ord(ch) - ord("A") + shift) % 26 + ord("A")))
        else:
            out.append(ch)
    return "".join(out)

cipher_pw = "cvpbPGS{P7e1S_54I35_71Z3}"
for k in range(26):
    candidate = caesar_shift(cipher_pw, k)
    if candidate.startswith("picoCTF{"):
        print(f"Shift {k:2d}: {candidate}")
```

---

## Hardening & Detecting Credential Stuffing in Production

Leaving reversible encodings (`Base64`, hex, static XOR, or Caesar shifts) inside a user store provides zero confidentiality once an attacker reads the table, and bare unsalted SHA-256 collapses just as quickly under GPU wordlists or identical-hash correlation across rows.

Real credential storage needs **Argon2id** (RFC 9106) with a fresh 16-byte CSPRNG salt per user and tuned memory/iteration parameters (for example, OWASP's baseline of 19 MiB memory, 2 iterations, 1 thread or higher depending on login latency budgets). Even Argon2id, however, only protects you when *your* database leaks. Credential stuffing succeeds because users reuse passwords across breached third-party sites, so attackers replay valid plaintext credentials directly against your login endpoint.

Defending that layer requires combining preventative controls with authentication telemetry:
- **Breached-password screening:** Check new and changed passwords at registration using k-anonymity SHA-1 prefix queries (sending only the first 5 hex chars of the digest so the plaintext never leaves your server).
- **Phishing-resistant MFA & rate controls:** Enforce WebAuthn / FIDO2 on privileged accounts and apply sliding-window throttling keyed on both source ASN/IP subnet and target username.
- **SIEM detection rules:** Alert on high-cardinality login failures from a single IP or ASN targeting dozens of distinct usernames in a short window (classic credential stuffing), followed by an anomalous `200 OK` session creation from an unseen user-agent or autonomous system.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/wah.gif)
