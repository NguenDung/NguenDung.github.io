---
title: "OverTheWire Krypton — Level 2 → 3"
description: "A step by step tutorial for OverTheWire Krypton Level 2 → 3."
pubDate: "2023-09-18"
slug: "overTheWire-Krypton-Level-2-to-3"
category: "Crypto"
series: "krypton"
seriesOrder: 3
difficulty: "Beginner"
tags: ["overthewire", "crypto", "classical-cipher", "suid", "ssh"]
officialUrl: "https://overthewire.org/wargames/krypton/krypton2.html"
comments: true
readingTime: 2
---

## Login

Log in as **krypton2** using the password from Level 1 → 2.

```bash
ssh krypton2@krypton.labs.overthewire.org -p 2231
# password: ROTTEN
````

> Why? Each level is a different UNIX user. To solve 2 → 3, you must be `krypton2`.

## Task

![Task placeholder](/assets/images/krypton/level-2-to-3/task.jpg)

This level uses a classic **Caesar cipher**. The setuid helper `encrypt` (owned by `krypton3`) looks for a **keyfile** in your **current working directory**. Create a workspace in `/tmp`, link the keyfile there, and make sure **krypton3** can access your directory.

## A little bit of Theory

* A **Caesar** (shift) cipher rotates letters by a fixed key `k` (A→B when `k=1`, etc.).
* If you discover one **plaintext–ciphertext** pair, you can compute `k`.
* To *decrypt* when the *encryption* key is `k`, use `26 - k` (mod 26).

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Caesar_cipher" target="_blank" rel="noopener">Caesar cipher</a>

## Solution

1. **Explore the level directory**

   ```bash
   cd /krypton/krypton2
   ls -la
   ```

   *Why?* Verify the presence of the setuid **`encrypt`** binary, the **keyfile**, and the sample ciphertext file.

   You should see something like:

   ```
   -rwsr-x--- 1 krypton3 krypton2 9032 encrypt
   -rw-r----- 1 krypton3 krypton3   27 keyfile.dat
   -rw-r----- 1 krypton2 krypton2   13 krypton3
   ```

   ![inspect placeholder](/assets/images/krypton/level-2-to-3/inspect.jpg)

2. **Prepare a writable, world-accessible working directory under `/tmp`**

   ```bash
   TMPDIR=$(mktemp -d)
   cd "$TMPDIR"
   ln -s /krypton/krypton2/keyfile.dat
   chmod 777 .
   ```

   *Why?* `encrypt` runs as **krypton3** and must be able to **cd** into your working dir and read the keyfile via the **symlink**.

3. **Derive the shift key using a known plaintext**

   ```bash
   echo "AAAAA" > encrypt.txt
   /krypton/krypton2/encrypt encrypt.txt
   ls -la
   cat ciphertext
   # → MMMMM
   ```

   *Why?* Encrypting `'AAAAA'` lets you measure the shift directly: **A → M** means the encryption key is **12** (A=1 → M=13 ⇒ +12).

   ![encrypt placeholder](/assets/images/krypton/level-2-to-3/encrypt.jpg)

4. **Compute the decryption key and decode the target file**

   * Decryption key = `26 - 12 = 14`.
   * A shift of 14 corresponds to `tr 'A-Za-z' 'O-ZA-No-za-n'`.

   ```bash
   cd /krypton/krypton2
   cat krypton3 | tr 'A-Za-z' 'O-ZA-No-za-n'
   ```

   *Why?* The `tr` mapping rotates letters by **14** positions (the inverse of the encryption key), yielding the plaintext password.

   ![decrypt placeholder](/assets/images/krypton/level-2-to-3/decrypt.jpg)

5. **Log into the next level**

   ```bash
   ssh krypton3@krypton.labs.overthewire.org -p 2231
   # password: CAESARISEASY
   ```

## Password

```
CAESARISEASY
```

**Troubleshooting**

* **`Permission denied` / `No such file`** → Ensure you ran `chmod 777 .` in `/tmp/...` and created the **symlink** `keyfile.dat` in the *same* working directory where you run `encrypt`.
* **Empty / wrong `ciphertext`** → Re-run `encrypt` from the directory containing both `encrypt.txt` and the symlinked `keyfile.dat`.
* **Wrong plaintext** → Double‑check the `tr` mapping uses **O-ZA-N** (shift 14), not ROT13.
* **Directory cleaned** → `/tmp` may be wiped; just re‑create with `mktemp -d`.

---

## Copy-paste quick run

```bash
ssh krypton2@krypton.labs.overthewire.org -p 2231
# password: ROTTEN

cd /krypton/krypton2
TMPDIR=$(mktemp -d); cd "$TMPDIR"
ln -s /krypton/krypton2/keyfile.dat
chmod 777 .
echo AAAAA > encrypt.txt
/krypton/krypton2/encrypt encrypt.txt
cat ciphertext   # expect MMMMM  → encryption key = 12
cd /krypton/krypton2
cat krypton3 | tr 'A-Za-z' 'O-ZA-No-za-n'   # decrypt with shift 14
# copy the output (password)

ssh krypton3@krypton.labs.overthewire.org -p 2231
# paste password
```

---

**Congrats 🎉** You reversed a setuid Caesar workflow and recovered the password — welcome to **krypton3**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

