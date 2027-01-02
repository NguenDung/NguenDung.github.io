---
title: "OverTheWire Krypton — Level 1 → 2"
description: "A step by step tutorial for OverTheWire Krypton Level 1 → 2."
pubDate: "2023-09-09"
slug: "overTheWire-Krypton-Level-1-to-2"
category: "Crypto"
series: "krypton"
seriesOrder: 2
difficulty: "Beginner"
tags: ["overthewire", "crypto", "classical-cipher", "encoding", "ssh"]
officialUrl: "https://overthewire.org/wargames/krypton/krypton1.html"
comments: true
readingTime: 5
---

## Login

Log in as **krypton1** using the password from Level 0 → 1.

```bash
ssh krypton1@krypton.labs.overthewire.org -p 2231
# password: KRYPTONISGREAT
```

> Why? Each Krypton level is a separate UNIX user (`krypton1`, `krypton2`, etc.). Linux Discretionary Access Control (DAC) isolates `/krypton/krypton1` so only `krypton1` (or an authorized group) can inspect this level's files.

## Task

![Task placeholder](/assets/images/krypton/level-1-to-2/task.jpg)

The password for level 2 is in the file `krypton2`.
It is encrypted using a simple rotation cipher (**ROT13**) and grouped into blocks of 5 letters to obfuscate word boundaries. In classical cryptography, fixed-width grouping prevents an analyst from immediately spotting one-letter words (`A`, `I`) or common short function words (`THE`, `AND`) by length alone.

## A little bit of Theory

* **ROT13** is a specific case of the **Caesar cipher** with a fixed shift $k = 13$ over the 26-letter Latin alphabet.
* Mathematically, mapping letters `A`–`Z` to integers $0\text{–}25$ turns encryption into modular addition: $E_k(x) = (x + k) \bmod 26$.
* Because the alphabet has 26 letters and $13 + 13 = 26 \equiv 0 \pmod{26}$, ROT13 is an **involution** (self-inverse): `ROT13(ROT13(text)) = text`. Applying the exact same mapping twice returns the original plaintext.
* **ASCII byte math vs. `tr`:** In ASCII, `'A'`–`'Z'` occupy `0x41`–`0x5A` (decimal `65`–`90`) and `'a'`–`'z'` occupy `0x61`–`0x7A` (decimal `97`–`122`). You cannot simply add `13` to a raw ASCII byte, because `'N'` (`78`) + `13` = `91` (`'['`), spilling out of the alphabet. Implementations either normalize to `[0, 25]` first (`((c - 'A' + 13) % 26) + 'A'`) or—like `tr`—build a 256-entry lookup table in memory and translate each input byte in $O(1)$ time:

```text
Input range:   A..M (65..77)   N..Z (78..90)   a..m (97..109)   n..z (110..122)
               │               │               │                │
               ▼ +13           ▼ -13           ▼ +13            ▼ -13
Output range:  N..Z (78..90)   A..M (65..77)   n..z (110..122)  a..m (97..109)
```

* **Why ROT13 breaks trivially:** A cipher with a fixed key $k = 13$ has a keyspace of **1** (and Caesar overall has only 25 non-trivial shifts). Even if word spacing is hidden, single-letter frequency counts (`E`, `T`, `A`, `O`, `I`, `N`) pass straight through unchanged, just shifted by 13 slots. Historically it was used on Usenet forums to hide spoilers or jokes—never to protect secrets.

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/ROT13" target="_blank" rel="noopener">ROT13</a>
* <a href="https://en.wikipedia.org/wiki/Caesar_cipher" target="_blank" rel="noopener">Caesar Cipher</a>

## Solution

1. **Navigate into the directory**

   ```bash
   cd /krypton/krypton1
   ls
   cat README
   ```

   *Why?* Reading `README` confirms the encryption method (ROT13) and shows where the file containing the password (`krypton2`) is located. Running `ls -la` also lets you inspect file ownership and the POSIX read bits (`r--`) granted to `krypton1`.

   ![inspect placeholder](/assets/images/krypton/level-1-to-2/inspect.jpg)

   → Instructions confirm the cipher is **ROT13**.

2. **Check the file `krypton2`**

   ```bash
   cat krypton2
   ```

   *Why?* Inspecting the file reveals the actual ciphertext, grouped into blocks of 5 characters for obfuscation.

   Example content:

   ```
   YRIRY GJB CNFFJBEQ EBGGRA
   ```

   ![cipher placeholder](/assets/images/krypton/level-1-to-2/cipher.jpg)

3. **Decrypt using `tr`**

   ```bash
   cat krypton2 | tr 'A-Za-z' 'N-ZA-Mn-za-m'
   ```

   *Why?* The `tr` command maps letters 13 positions forward/backward, effectively performing ROT13 decryption. Notice why both cases are written explicitly: `tr` compares raw byte values rather than matching case-insensitively, and `'N-ZA-Mn-za-m'` splits the 26-letter alphabet at `'N'`/`'n'` so `'A'` maps to `'N'`, `'M'` maps to `'Z'`, and `'N'` wraps cleanly back to `'A'`. Non-alphabetic characters (spaces and newlines) are not in the first set, so `tr` passes them straight through untouched.

   → Result:

   ```
   LEVEL TWO PASSWORD ROTTEN
   ```

   ![decrypt placeholder](/assets/images/krypton/level-1-to-2/decrypt.jpg)

4. **Log into the next level**

   ```bash
   ssh krypton2@krypton.labs.overthewire.org -p 2231
   # password: ROTTEN
   ```

### Companion Verification with Python & `file`

If you want to confirm the file type or verify the rotation without relying on shell character ranges, `file` confirms plain ASCII text and Python's built-in `codecs` module provides a `rot_13` codec directly:

```bash
file /krypton/krypton1/krypton2
python3 -c "import codecs; print(codecs.decode('YRIRY GJB CNFFJBEQ EBGGRA', 'rot_13'))"
```

This is especially handy on systems with non-POSIX locale settings where `A-Z` range expansion in some tools can follow collation order rather than raw ASCII byte order.

## Password

```
ROTTEN
```

**Troubleshooting**

* **Wrong result?** → Make sure you used the correct `tr` command (upper & lower case included) and didn't omit the second half (`A-M` / `a-m`). If your locale reorders character ranges, prefix with `LC_ALL=C tr ...` so ranges follow strict ASCII byte order.
* **`tr: extra operand`** → `tr` reads only from `stdin`, not from a filename argument. Always pipe into it (`cat krypton2 | tr ...`) or use input redirection (`tr ... < krypton2`).
* **Extra spaces/newlines** → Carefully copy only the password (`ROTTEN`), not the entire `LEVEL TWO PASSWORD ROTTEN` phrase.
* Still confused? → Try an online tool like <a href="https://cryptii.com/" target="_blank" rel="noopener">Cryptii ROT13</a>.

---

## Copy-paste quick run

```bash
ssh krypton1@krypton.labs.overthewire.org -p 2231
# password: KRYPTONISGREAT

cd /krypton/krypton1
cat krypton2 | tr 'A-Za-z' 'N-ZA-Mn-za-m'
# → LEVEL TWO PASSWORD ROTTEN

ssh krypton2@krypton.labs.overthewire.org -p 2231
# password: ROTTEN
```

---

**Congrats 🎉** You solved Krypton **Level 1 → 2** using ROT13 — welcome to **krypton2**!

---

## Defensive Takeaway: Why Monoalphabetic Shifts Collapse in Real Software

Fixed rotation and simple substitution tricks still show up in malware droppers, legacy config parsers, and "homegrown" XOR-with-a-constant obfuscators. From a defensive engineering standpoint, they fail two core security properties:

1. **No semantic security (IND-CPA):** Encrypting the same plaintext byte always yields the same ciphertext byte. Patterns, file headers, and statistical frequencies survive intact, and `strings` or simple sliding-window scripts recover them immediately.
2. **No integrity check:** Flipping or altering bytes in `krypton2` produces altered plaintext with no authentication failure, leaving unauthenticated ciphers vulnerable to silent tampering.

Modern applications protect sensitive data using **authenticated encryption with associated data (AEAD)**—such as AES-256-GCM or ChaCha20-Poly1305—paired with a unique per-message nonce so repeated plaintexts never produce identical ciphertexts, alongside strict OS file permissions (`0600`/`0400`) and dedicated service accounts.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/protections/sui.gif)

