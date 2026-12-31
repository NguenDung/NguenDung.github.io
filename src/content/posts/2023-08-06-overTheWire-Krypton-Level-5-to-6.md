---
title: "OverTheWire Krypton — Level 5 → 6"
description: "A step by step tutorial for OverTheWire Krypton Level 5 → 6."
pubDate: "2023-10-12"
slug: "overTheWire-Krypton-Level-5-to-6"
category: "Crypto"
series: "krypton"
seriesOrder: 6
difficulty: "Beginner"
tags: ["overthewire", "crypto", "classical-cipher", "frequency-analysis", "ssh"]
officialUrl: "https://overthewire.org/wargames/krypton/krypton5.html"
comments: true
readingTime: 5
---

## Login

Log in as **krypton5** using the password from Level 4 → 5.

```bash
ssh krypton5@krypton.labs.overthewire.org -p 2231
# password: CLEARTEXT
```

> Why? Each level runs under a separate UNIX user (`krypton5`). Linux enforces file ownership and `0640` VFS permissions on `/krypton/krypton5/krypton6`, so you must authenticate as `krypton5` to read the target ciphertext.

## Task

![Task placeholder](/assets/images/krypton/level-5-to-6/task.jpg)

This level is another **Vigenère cipher**, but this time the **key length is unknown**.
The password for the next level is in `krypton6`.

## Estimating an unknown period (Kasiski & Friedman)

When the Vigenère key length $L$ is withheld, you cannot slice the ciphertext into $L$ Caesar columns right away. Instead, cryptanalysis adds a preliminary **period-recovery** phase using two statistical fingerprints that survive polyalphabetic encryption:

1. **Friedman test & Index of Coincidence (IoC):** The Index of Coincidence measures the probability that two randomly chosen letters from a text of length $N$ are identical:

   $$\text{IoC} = \frac{\sum_{c=\text{A}}^{\text{Z}} n_c(n_c - 1)}{N(N - 1)}$$

   For uniform random letters, $\text{IoC} \approx 1/26 \approx 0.0385$; for English prose, $\text{IoC} \approx 0.0667$. Testing candidate key lengths $L = 2, 3, 4, \dots$ and averaging the IoC across slices `s[i::L]` keeps wrong guesses near `0.0385` because multiple shifts stay mixed. Once $L$ hits the true period (or a multiple $k \cdot L$), every slice becomes a pure monoalphabetic shift and the average IoC jumps sharply toward `0.0667`.
2. **Kasiski examination:** Whenever a common English trigram (`THE`, `ING`, `AND`) occurs twice at positions separated by a multiple of $L$, both occurrences align with the same window of the repeating key and encrypt to the exact same ciphertext trigram. Taking $\gcd(\Delta_1, \Delta_2, \dots)$ over distances between repeated sequences narrows $L$ down to a handful of divisors, which automated solvers combine with IoC scoring.

   ```
   Plaintext:  ... T H E ... [ distance = k * L ] ... T H E ...
   Key slice:  ... K2 K3 K4 ...                   ... K2 K3 K4 ...
   Ciphertext: ... X Q M ...                      ... X Q M ...
   ```

3. **Column decryption:** Once the period $L$ is isolated, each of the $L$ columns collapses to a single Caesar shift and breaks with standard frequency analysis just like Level 4 → 5.

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Kasiski_examination" target="_blank" rel="noopener">Kasiski examination</a>
* <a href="https://en.wikipedia.org/wiki/Index_of_coincidence" target="_blank" rel="noopener">Index of coincidence</a>
* <a href="https://www.dcode.fr/vigenere-cipher" target="_blank" rel="noopener">dCode Vigenère solver</a>

## Solution

1. **Explore the directory**

   ```bash
   cd /krypton/krypton5
   ls -la
   cat README
   ```

   Output (excerpt):

   ```
   Frequency analysis can break a known key length as well.
   Lets try one last polyalphabetic cipher, but this time the key length is unknown.
   ```

   ![inspect](/assets/images/krypton/level-5-to-6/inspect.jpg)

   *Why?* Reading `README` confirms there is no explicit key-length hint this time, while `ls -la` shows multiple sample ciphertexts (`found1`, `found2`, `found3`) available to build a clean statistical profile.

2. **Get a long ciphertext and run automatic decryption**

   * Copy the content of `found1` (or `found2`) into **dCode – Vigenère solver**.
   * Select **Automatic Decryption** (no need to provide key length).
   * The solver estimates the period via IoC / Kasiski spacing and scores each column's Caesar shift.

   Example result:

   ```
   Key: KEYLENGTH
   ```

   ![cat](/assets/images/krypton/level-5-to-6/cat.jpg)
   ![key placeholder](/assets/images/krypton/level-5-to-6/key.jpg)

   **Verifying period $L$ locally with Python:** Instead of trusting an online solver blindly, you can sweep candidate key lengths $L = 2..15$ in `python3` after stripping non-`A-Z` bytes. Watching the mean slice IoC jump toward `~0.066` at $L = 9$ (the exact length of `KEYLENGTH`)—and again at its harmonic $L = 18$—confirms the period directly and prevents picking a doubled key like `KEYLENGTHKEYLENGTH`:

   ```bash
   python3 -c "import re,collections; s=re.sub('[^A-Z]','',open('found1').read()+open('found2').read()); ioc=lambda t: sum(n*(n-1) for n in collections.Counter(t).values())/(len(t)*(len(t)-1)); print([(L, round(sum(ioc(s[i::L]) for i in range(L))/L, 4)) for L in range(2,16)])"
   ```

3. **Decrypt the target file `krypton6`**

   * Content of `krypton6` is a short ciphertext: `BELOS Z`.
   * Back on dCode, enter `BELOS Z` as ciphertext.
   * Choose **KNOWING THE KEY/PASSWORD** and set it to `KEYLENGTH`.
   * Decrypt → result:

   ```
   RANDOM
   ```
   ![kryp6](/assets/images/krypton/level-5-to-6/kryp6.jpg)
   ![decrypt](/assets/images/krypton/level-5-to-6/decrypt.jpg)

   *Note:* Notice that `BELOS Z` has a space separating a 5-letter group and a 1-letter group (`BELOSZ`). Just as in Level 4 → 5, that space is purely formatting—only the 6 alphabetic characters consume key bytes (`K-E-Y-L-E-N` aligns with `B-E-L-O-S-Z` to yield `R-A-N-D-O-M`).

4. **Log into the next level**

   ```bash
   ssh krypton6@krypton.labs.overthewire.org -p 2231
   # password: RANDOM
   ```

## Password

```
RANDOM
```

**Troubleshooting**

* **Wrong output or random-looking key** → Run **Automatic Decryption** on a combined or longer ciphertext (`found1` + `found2` + `found3`) rather than `krypton6` itself (6 letters cannot support IoC or frequency statistics).
* **Multiple candidate keys / doubled period** → Because any multiple $2L$ of the true period $L$ also keeps each slice monoalphabetic, check if a proposed key is two copies of a shorter word and reduce it to the smallest repeating unit (`KEYLENGTH`) that yields clean English.
* **Offline route** → Run the Python IoC sweep above (or Kasiski trigram spacing) to pinpoint $L = 9$, then crack each of the 9 Caesar columns by frequency analysis.

## Why hiding parameters fails: Kerckhoffs's principle

Level 5 → 6 illustrates why **withholding the key length**—or any structural parameter of a cipher—does not turn a periodic substitution into a secure scheme. Relying on an attacker not knowing $L$ is classic **security through obscurity**, and statistical tests like IoC and Kasiski examination recover the period automatically.

Modern cryptographic protocols follow **Kerckhoffs's principle**: a system must stay secure even when the attacker knows the algorithm, block size, key length, and framing format completely, with secrecy concentrated strictly in a high-entropy key (128 or 256 bits) and enforced protocol invariants:

* **No periodic key reuse:** Modern AEAD ciphers (AES-GCM, ChaCha20-Poly1305) derive a non-repeating keystream from a secret key and a unique per-message nonce rather than cycling over a fixed keyword.
* **Public framing, uniform ciphertext:** Nonce lengths and packet sizes sit in cleartext headers, yet the encrypted payload remains computationally indistinguishable from random bytes.
* **Authenticated integrity:** A built-in MAC tag rejects tampered or truncated ciphertexts before plaintext is ever released.

---

## Copy-paste quick run

```bash
ssh krypton5@krypton.labs.overthewire.org -p 2231
# password: CLEARTEXT

cd /krypton/krypton5
# Paste found1 into dCode -> auto decrypt -> key KEYLENGTH
# Decrypt krypton6 with key KEYLENGTH -> RANDOM

ssh krypton6@krypton.labs.overthewire.org -p 2231
# password: RANDOM
```

---

**Congrats 🎉** You just broke a Vigenère cipher **without knowing the key length**, and advanced to **krypton6**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)


