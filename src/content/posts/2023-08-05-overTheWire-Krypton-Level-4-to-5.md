---
title: "OverTheWire Krypton — Level 4 → 5"
description: "A step by step tutorial for OverTheWire Krypton Level 4 → 5."
pubDate: "2023-10-03"
slug: "overTheWire-Krypton-Level-4-to-5"
category: "Crypto"
series: "krypton"
seriesOrder: 5
difficulty: "Beginner"
tags: ["overthewire", "crypto", "classical-cipher", "frequency-analysis", "ssh"]
officialUrl: "https://overthewire.org/wargames/krypton/krypton4.html"
comments: true
readingTime: 6
---

## Login

Log in as **krypton4** using the password from Level 3 → 4.

```bash
ssh krypton4@krypton.labs.overthewire.org -p 2231
# password: BRUTE
```

> Why? Each Krypton level corresponds to a distinct Linux UID. As shown in `ls -la` below, `krypton5` carries `-rw-r-----` (`0640`) permissions owned by `krypton4:krypton4`—the kernel's VFS layer rejects `open(2)` calls from any other unprivileged user.

## Task

![Task placeholder](/assets/images/krypton/level-4-to-5/task.jpg)

This level uses a **Vigenère cipher**. You have two longer English ciphertexts and you **know the key length is 6**.
The password for level 5 is stored in `krypton5`, encrypted with the **same 6-letter key**.

## Polyalphabetic shifts & column slicing

Unlike monoalphabetic substitution, a **Vigenère cipher** is **polyalphabetic**: it cycles through $L$ separate Caesar shifts defined by a repeating keyword $K = (k_0, k_1, \dots, k_{L-1})$:

$$c_i = (p_i + k_{i \bmod L}) \bmod 26, \qquad p_i = (c_i - k_{i \bmod L}) \bmod 26$$

* **Byte arithmetic mod 26:** In ASCII, uppercase letters `A`–`Z` occupy bytes `0x41`–`0x5A`, so mapping a character `ch` into $\mathbb{Z}_{26}$ is simply `ord(ch) - ord('A')`. Each position is shifted by the corresponding letter of the repeating key.
* **Coset decomposition:** Knowing $L = 6$ reduces a $26^6 = 308,915,776$ joint keyspace into **six independent 26-way Caesar shifts** ($6 \times 26 = 156$ candidates total). Every index $i \equiv r \pmod 6$ belongs to column $r$ and preserves English letter frequencies rotated cyclically by $k_r$, which solvers rank using the $\chi^2$ goodness-of-fit statistic.

```
Ciphertext stream (spaces stripped):
  Index:   0  1  2  3  4  5 |  6  7  8  9 10 11 | 12 ...
  Key:    k0 k1 k2 k3 k4 k5 | k0 k1 k2 k3 k4 k5 | k0 ...

Slice into 6 independent Caesar cosets:
  Column 0: indices 0, 6, 12, ...  --> shifted by k0
  Column 1: indices 1, 7, 13, ...  --> shifted by k1
  ...
  Column 5: indices 5, 11, 17, ... --> shifted by k5
```

* **Direct inversion:** Once the 6 key letters are recovered, subtracting $k_{i \bmod 6} \pmod{26}$ from each ciphertext letter recovers the plaintext deterministically.

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Vigen%C3%A8re_cipher" target="_blank" rel="noopener">Vigenère cipher</a>
* <a href="https://www.dcode.fr/vigenere-cipher" target="_blank" rel="noopener">dCode Vigenère solver</a>

## Solution

1. **Inspect the level directory**

   ```bash
   cd /krypton/krypton4
   ls -la
   ```

   You’ll see:

   ```
   -rw-r----- 1 krypton4 krypton4 1740 found1
   -rw-r----- 1 krypton4 krypton4 2943 found2
   -rw-r----- 1 krypton4 krypton4  287 HINT
   -rw-r----- 1 krypton4 krypton4   10 krypton5
   -rw-r----- 1 krypton4 krypton4 1385 README
   ```

   ![inspect placeholder](/assets/images/krypton/level-4-to-5/inspect.jpg)

2. **Read the README**

   ```bash
   cat README
   ```

   Output (truncated):

   ```
   This level is a Vigenère Cipher. You have intercepted two longer, english
   language messages. You also have a key piece of information. You know the key length!
   For this exercise, the key length is 6. The password to level five is in the usual place...
   ```

   *Why?* The README explicitly states the key length = 6. That’s the crucial clue.

   ![readme](/assets/images/krypton/level-4-to-5/readme.jpg)

3. **Preview one of the ciphertexts**

   ```bash
   cat found1 | head
   ```

   ```
   YYTCS JZIB AGY...
   ```

   These are long ciphertexts (`1,740` bytes in `found1` and `2,943` bytes in `found2`) used to deduce the key. Notice the grouping spaces (`YYTCS JZIB AGY...`): classical cipher challenges strip punctuation and group letters for readability. Those spaces are **not** encrypted bytes—only `A`–`Z` characters advance the key index $i \bmod 6$.

   ![cat](/assets/images/krypton/level-4-to-5/cat.jpg)

4. **Recover the key (length = 6) from a long ciphertext**

   Use an online Vigenère breaker (for convenience):

   * Open **dCode – Vigenère cipher**.
   * Paste the content of **`found1`** (or `found2`) into **VIGENERE CIPHERTEXT**.
   * Choose **“KNOWING THE KEY-LENGTH/SIZE”** and set it to **6**.
   * Click **Decrypt** and note the proposed key.

   Example result:

   ```
   Key: FREKEY
   ```

   *Why?* Splitting `found1` (~1,450 letters) across 6 columns leaves ~240 letters per column—plenty for `E`, `T`, `A`, and `O` peaks to dominate statistical noise. Using `found2` provides ~400 letters per column, sharpening the $\chi^2$ score for each Caesar shift even further.

   **Alternative offline check (`python3`):** You can cross-check the per-column frequencies locally without touching a web solver. Using `tr -cd 'A-Z' | wc -c` confirms the true alphabetic sample count, and slicing the stripped string in Python with `s[i::6]` inspects the top letters in each of the 6 cosets:

   ```bash
   python3 -c "import re, collections; s=re.sub('[^A-Z]','',open('found2').read()); print([collections.Counter(s[i::6]).most_common(3) for i in range(6)])"
   ```

   Because the top character in each column usually maps to plaintext `E` (shift `4`), subtracting `4` modulo 26 from the dominant letter gives an immediate local sanity check on `FREKEY`.

   ![config](/assets/images/krypton/level-4-to-5/config.jpg)
   ![key placeholder](/assets/images/krypton/level-4-to-5/key.jpg)

5. **Decrypt `krypton5` with the recovered key**

   ```bash
   cat krypton5
   # HCIKV RJ0X
   ```

   * Still on dCode, paste the content of **`krypton5`**.
   * Choose **“KNOWING THE KEY/PASSWORD”** and enter the recovered key: `FREKEY`.
   * Decrypt → Result:

   ```
   CLEARTEXT
   ```

   *Why?* `krypton5` is encrypted with the exact same 6-letter key. Notice how the solver skips whitespace separators so key indices `0..5` stay aligned strictly with the alphabetic characters. Once the key is known, the short ciphertext decrypts immediately.
   
   ![kryp5](/assets/images/krypton/level-4-to-5/kryp5.jpg)
   ![setin](/assets/images/krypton/level-4-to-5/setin.jpg)
   ![decrypt placeholder](/assets/images/krypton/level-4-to-5/decrypt.jpg)

6. **Log into the next level**

   ```bash
   ssh krypton5@krypton.labs.overthewire.org -p 2231
   # password: CLEARTEXT
   ```

## Password

```
CLEARTEXT
```

**Troubleshooting**

* **Key looks wrong / gibberish output** → Try the larger ciphertext (`found2`, 2,943 bytes vs 1,740 bytes in `found1`) or verify that **key length = 6** is set and spaces/newlines are not counted as key-advancing positions.
* **Multiple keys suggested** → In a ~240-letter column, `T` or `A` can occasionally edge out `E`. Prefer the key that produces clean English across **both** `found1` and `found2`.
* **Manual route (no web)** → Strip non-`A-Z` characters, slice into 6 columns (`s[0::6]` through `s[5::6]`), and pick the shift $k_r$ minimizing $\chi^2$ error per column.

## Hardening note: repeating keystreams and modern nonce reuse

Mathematically, Vigenère is a **periodic running-key stream cipher** with a 6-byte repeating keystream (`FREKEYFREKEY...`). Reusing a short keystream across positions—and across separate files (`found1`, `found2`, `krypton5`)—breaks confidentiality because an attacker can group bytes encrypted under the same offset and exploit language redundancy.

The exact same mathematical flaw still breaks modern cryptography whenever **nonces are reused** in stream ciphers or counter-mode AEADs such as **AES-CTR**, **AES-GCM**, or **ChaCha20-Poly1305**. In CTR mode, encryption computes $C = P \oplus E_K(\text{Nonce} \parallel \text{Counter})$. Reusing the same `(Key, Nonce)` across two messages produces:

$$C_1 \oplus C_2 = (P_1 \oplus S) \oplus (P_2 \oplus S) = P_1 \oplus P_2$$

The keystream $S$ cancels out completely, degrading a 256-bit modern cipher into a classical two-time pad vulnerable to frequency analysis and crib-dragging. Production systems prevent this by enforcing unique 96-bit nonces (or 192-bit random nonces in XChaCha20), monotonic per-session counters, and periodic key rotation via HKDF.

---

## Copy-paste quick run

```bash
ssh krypton4@krypton.labs.overthewire.org -p 2231
# password: BRUTE

cd /krypton/krypton4
cat README
cat found1 | head
# → copy text into dCode, set key length = 6 → get FREKEY
# Decrypt krypton5 with FREKEY → CLEARTEXT

ssh krypton5@krypton.labs.overthewire.org -p 2231
# password: CLEARTEXT
```

---

**Congrats 🎉** You used the known key length to break a Vigenère cipher and recover the next password — welcome to **krypton5**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

