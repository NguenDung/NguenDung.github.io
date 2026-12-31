---
title: "OverTheWire Krypton — Level 3 → 4"
description: "A step by step tutorial for OverTheWire Krypton Level 3 → 4."
pubDate: "2023-09-24"
slug: "overTheWire-Krypton-Level-3-to-4"
category: "Crypto"
series: "krypton"
seriesOrder: 4
difficulty: "Beginner"
tags: ["overthewire", "crypto", "classical-cipher", "frequency-analysis", "ssh"]
officialUrl: "https://overthewire.org/wargames/krypton/krypton3.html"
comments: true
readingTime: 5
---

## Login

Log in as **krypton3** using the password from Level 2 → 3.

```bash
ssh krypton3@krypton.labs.overthewire.org -p 2231
# password: CAESARISEASY
```

> Why? Each Krypton level maps to a separate UNIX account (`krypton3`, `krypton4`, etc.). Under Linux VFS discretionary access control (DAC), `/krypton/krypton3/krypton4` is owned by `krypton3` with `0640` (`-rw-r-----`) permissions, so the kernel's `inode_permission` check only allows a process running with `euid=krypton3` (or group `krypton3`) to `open(2)` it.

## Task

![Task placeholder](/assets/images/krypton/level-3-to-4/task.jpg)

The password for level 4 is stored in the file `krypton4`.
You also have three ciphertext files (`found1`, `found2`, `found3`) encrypted with the **same substitution key**.
This allows you to perform **frequency analysis**.

## A little bit of Theory

A **monoalphabetic substitution cipher** defines a fixed bijection $\pi: \Sigma \to \Sigma$ over the 26-letter alphabet, replacing every plaintext letter $x$ with $\pi(x)$. At first glance, the keyspace looks massive ($26! \approx 4.03 \times 10^{26}$ permutations), making brute-force key search infeasible. Yet the cipher collapses rapidly under **frequency analysis** because a deterministic 1-to-1 map preserves every statistical invariant of the source language:

* **Monogram distribution:** In standard English prose, **E** appears ~12.7% of the time, followed by **T** (~9.1%), **A** (~8.2%), **O** (~7.5%), **I** (~7.0%), and **N** (~6.7%). Relabeling symbols changes the labels on the histogram bars, not their heights.
* **Unicity distance:** Because English carries roughly 1.0–1.5 bits of entropy per character (high redundancy), the *unicity distance* of a simple substitution cipher is only around **27–30 characters**. When the **same key** is reused across `found1`, `found2`, and `found3`, we have far more ciphertext than needed to pin down the entire mapping uniquely.
* **Bigrams, trigrams, and doubled letters:** Raw monogram counts often tie in the middle of the distribution (`A/O/I/N/S/H/R`). Checking common digraphs (`TH`, `HE`, `IN`, `ER`), doubled letters (`LL`, `EE`, `SS`, `OO`), and 3-letter words (`THE`, `AND`) resolves ambiguities quickly.
* **Mapping construction:** Comparing ciphertext counts against expected English letter frequencies lets you build the inverse permutation $\pi^{-1}$ iteratively and verify it directly on the sample prose.

```
Plaintext stats  --[ fixed bijection pi(x) ]-->  Ciphertext stats
  E (~12.7%)                                        S (highest count)
  T (~9.1%)                                         Q (2nd highest)
  THE (trigram)                                     Q S ?  (repeats together)
```

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Frequency_analysis" target="_blank" rel="noopener">Frequency analysis</a>
* <a href="https://en.wikipedia.org/wiki/Unicity_distance" target="_blank" rel="noopener">Unicity distance</a>

## Solution

1. **Explore the directory**

   ```bash
   cd /krypton/krypton3
   ls -la
   ```

   *Why?* Confirm the presence of `found1`, `found2`, `found3`, `krypton4`, and hints, and inspect file sizes and UNIX permissions (`ls -la`) so you know how large your statistical sample is.

   ![inspect placeholder](/assets/images/krypton/level-3-to-4/inspect.jpg)

2. **Count character frequencies**

   Method A (simple + stable):

   ```bash
   cat found1 found2 found3 | tr -cd 'A-Z' | fold -w1 | sort | uniq -c | sort -nr
   ```

   Method B (loop style):

   ```bash
   for i in {A..Z}; do
     cnt=$(cat found1 found2 found3 | tr -cd "$i" | wc -c)
     printf "%5d %s\n" "$cnt" "$i"
   done | sort -nr
   ```

   *Why?* Concatenating all three sample files maximizes sample size and smooths out per-paragraph variance. Under the hood, `tr -cd 'A-Z'` operates at the byte-stream level, deleting whitespace, punctuation, and newlines (`-c` complements the `A-Z` range), while `fold -w1` emits one character per line so `sort | uniq -c` can aggregate exact counts. Setting `LC_ALL=C` before `sort` ensures deterministic byte-wise ASCII sorting regardless of shell locale.

   ![freq placeholder](/assets/images/krypton/level-3-to-4/freq.jpg)

3. **Build a substitution mapping**

   Example output:

   ```
   456 S
   340 Q
   301 J
   257 U
   ...
   ```

   → Guess `S ≈ E`, `Q ≈ T`, `J ≈ A`, … and adjust based on context.
   Use English frequency order: **ETAOINSRHDLU...**

   **Companion inspection with Python:** When single-letter counts tie in the middle of the table, `python3` with `collections.Counter` makes bigram inspection trivial. Checking the top adjacent pairs across `found1`–`found3` helps confirm which ciphertext symbols represent `TH`, `HE`, or `IN` before you finalize the 26-letter key:

   ```bash
   python3 -c "import collections, re; t=re.sub('[^A-Z]','',open('found1').read()+open('found2').read()+open('found3').read()); print(collections.Counter(zip(t,t[1:])).most_common(10))"
   ```

4. **Test mapping against `krypton4`**

   ```bash
   cat krypton4 | tr 'SQJUBNGCDZVWMYTXKELAFIORHP' 'EATSORNIHCLDUPYFWGMBKVXQJZ'
   ```

   Output:

   ```
   WELL DONE THE LEVEL FOUR PASSWORD IS BRUTE
   ```

   ![decrypt placeholder](/assets/images/krypton/level-3-to-4/decrypt.jpg)

   Notice how `tr` builds a 256-byte translation table mapping the $k$-th byte of the first string to the $k$-th byte of the second string in a single linear pass. Any duplicate letter or missing character in either 26-letter string silently skews the table (if the second string is shorter, `tr` pads with its final byte). Testing your mapping on `found1` first is a reliable sanity check: once `found1` reads as clean English prose, `krypton4` decrypts cleanly too.

5. **Log into the next level**

   ```bash
   ssh krypton4@krypton.labs.overthewire.org -p 2231
   # password: BRUTE
   ```

## Password

```
BRUTE
```

**Troubleshooting**

* If the output is garbled → tweak the frequency mapping order, paying attention to mid-frequency groups (`A/O/I/N` and `R/S/H/D`) that commonly swap ranks across short texts.
* Make sure to include all 26 unique letters in both `tr` strings (`printf '%s' '...' | fold -w1 | sort -u | wc -l` should equal `26`), and verify your mapping against `found1` first so rare letters (`B`, `V`, `K`, `X`, `Q`, `J`, `Z`) stand out in context.
* `/tmp` cleanup issues do not apply here — all files are read directly from `/krypton/krypton3`.

## Defensive takeaway: why deterministic maps fail IND-CPA

Monoalphabetic substitution fails a foundational requirement of modern symmetric cryptography: **ciphertext indistinguishability under chosen-plaintext attack (IND-CPA)**. Because the cipher applies a deterministic, symbol-by-symbol bijection with no diffusion and no per-message nonce, identical plaintext letters always map to identical ciphertext bytes—leaking both character histograms and word-shape patterns across messages.

Modern authenticated ciphers such as **AES-GCM** and **ChaCha20-Poly1305** close this vulnerability class at three levels:

1. **Block-wide confusion and diffusion:** Rather than substituting individual characters, modern primitives mix bits across 128-bit or 512-bit internal states over multiple rounds so flipping one plaintext bit flips roughly half the ciphertext bits.
2. **Unique per-message nonces/IVs:** Encrypting the same plaintext twice under the same key with distinct nonces produces statistically uniform, uncorrelated byte streams—eliminating frequency analysis entirely.
3. **Authentication tags (AEAD):** A cryptographic MAC tag verifies ciphertext integrity before any plaintext is returned, preventing attackers from probing or mutating bytes silently.

---

## Copy-paste quick run

```bash
ssh krypton3@krypton.labs.overthewire.org -p 2231
# password: CAESARISEASY

cd /krypton/krypton3
cat found1 found2 found3 | tr -cd 'A-Z' | fold -w1 | sort | uniq -c | sort -nr
# build mapping from frequency
cat krypton4 | tr 'SQJUBNGCDZVWMYTXKELAFIORHP' 'EATSORNIHCLDUPYFWGMBKVXQJZ'
# → WELL DONE THE LEVEL FOUR PASSWORD IS BRUTE

ssh krypton4@krypton.labs.overthewire.org -p 2231
# password: BRUTE
```

---

**Congrats 🎉** You broke a monoalphabetic substitution with frequency analysis — welcome to **krypton4**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

