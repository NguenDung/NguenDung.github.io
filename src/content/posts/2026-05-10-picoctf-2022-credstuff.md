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
readingTime: 4
---

# picoCTF 2022 — Credstuff

Halloo **SuiiKawaii** dessu!! Not every security puzzle needs a disassembler or a heavy Python script—sometimes an incident response task comes down to clean UNIX text-stream triage and spotting a classic encoding quirk in seconds. In **picoCTF 2022 — Credstuff**, we are handed a simulated credential breach archive and asked to recover one specific user's flag-bearing password.

![Suisei](/assets/images/advice/linux.gif)

## Challenge Context & Archive Hygiene

The prompt supplies `leak.tar` and names a target account: `cultiris`. Whenever you receive an archive from a CTF challenge or an incident dump, inspect its contents before unpacking so you know whether it writes relative paths safely inside a subdirectory or drops files directly into your current working directory.

```bash
$ tar -tvf leak.tar
drwxr-xr-x 0/0               0 2022-03-16 02:14 leak/
-rw-r--r-- 0/0            4766 2022-03-16 02:14 leak/usernames.txt
-rw-r--r-- 0/0           10234 2022-03-16 02:14 leak/passwords.txt

$ tar -xf leak.tar && cd leak
$ wc -l usernames.txt passwords.txt
  500 usernames.txt
  500 passwords.txt
```

---

## Line-Aligned Lookup with Coreutils

Because both files have exactly 500 lines in lockstep order, we only need the exact 1-based line number of `cultiris` in `usernames.txt`. One subtle trap when grepping usernames is substring matching: searching for `cultiris` without anchors could also hit `cultiris2` or `mycultiris`. Using `-n` (line number), `-F` (fixed string, no regex surprises), and `-x` (match the whole line) eliminates false positives cleanly.

```bash
$ line=$(grep -nFx "cultiris" usernames.txt | cut -d: -f1)
$ echo "Matched line: $line"
Matched line: 378
$ sed -n "${line}p" passwords.txt
cvpbPGS{P7e1S_54I35_71Z3}
```

If you prefer a single-pass pipeline without temporary shell variables, `paste` zips two files column-by-column using a tab delimiter, allowing `awk` to match column 1 strictly and print column 2:

```bash
$ paste usernames.txt passwords.txt | awk -F'\t' '$1 == "cultiris" { print $2 }'
cvpbPGS{P7e1S_54I35_71Z3}
```

Both approaches are `O(N)` streaming operations—meaning even if a real-world credential dump had 50 million lines instead of 500, `grep`/`awk` would stream through it in constant memory without loading the files into RAM.

---

## Identifying & Decoding ROT13

Look closely at the recovered token: `cvpbPGS{P7e1S_54I35_71Z3}`. Even before running any script, the seven-character prefix `cvpbPGS` before `{` stands out immediately:

- `c` → `p` (`+13`)
- `v` → `i` (`+13`)
- `p` → `c` (`+13`)
- `b` → `o` (`+13`)
- `PGS` → `CTF` (`+13`)

Because ROT13 is an involution (`13 + 13 = 26 mod 26`), applying the same shift again restores the plaintext. Digits (`7`, `1`, `3`, `5`, `4`) and symbols (`{`, `_`, `}`) remain untouched. You can decode it directly in the terminal with `tr` or verify all 26 Caesar shifts in Python to confirm there is no ambiguity:

```bash
$ sed -n "${line}p" passwords.txt | tr 'A-Za-z' 'N-ZA-Mn-za-m'
```

And here is a reusable Python check that tests all 26 alphabetic rotations and filters for the expected prefix:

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

## Why Obfuscated Password Files Still Fail in Production

In real breaches, developers occasionally mistake reversible encodings (Base64, hex, XOR with a static key, or Caesar shifts) for password protection. As `Credstuff` illustrates, once an attacker obtains the table, any unkeyed or fixed-key encoding collapses instantaneously.

Proper defense requires two separate layers:

1. **At rest (database compromise):** Store passwords with a memory-hard, per-user salted KDF such as **Argon2id** (`argon2-cffi`), never reversible ciphers or bare SHA-256. A unique random 16-byte salt ensures identical passwords produce unrelated digests, defeating cross-account correlation.
2. **At login (credential stuffing):** Even strong hashing cannot stop an attacker who replays plaintext passwords leaked from *another* site. Pair login endpoints with breached-password checks (k-anonymity prefix lookups against known dumps), per-account + IP-subnet rate caps, and phishing-resistant MFA (WebAuthn / FIDO2).

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/advice/suihi.gif)
