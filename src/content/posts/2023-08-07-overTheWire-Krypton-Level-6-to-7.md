---
title: "OverTheWire Krypton — Level 6 → 7"
description: "A step by step tutorial for OverTheWire Krypton Level 6 → 7."
pubDate: "2023-10-22"
slug: "overTheWire-Krypton-Level-6-to-7"
category: "Crypto"
series: "krypton"
seriesOrder: 7
difficulty: "Beginner"
tags: ["overthewire", "crypto", "xor", "prng-hashing", "ssh"]
officialUrl: "https://overthewire.org/wargames/krypton/krypton6.html"
comments: true
readingTime: 5
---

## Login

```bash
ssh krypton6@krypton.labs.overthewire.org -p 2231
# password: RANDOM
```

> Why? Each level uses a different UNIX account. The password is passed forward from Level 5 → 6.

## Task

![Task placeholder](/assets/images/krypton/level-6-to-7/task.jpg)

This level introduces a **stream cipher**.
You are given an `encrypt6` binary that uses a hidden `keyfile.dat` plus a weak “random” generator.
Your target is `/krypton/krypton6/krypton7`, which is encrypted with the same mechanism.

Hints in the level suggest:

* The random generator is **periodic** (8‑bit LFSR).
* You can run chosen‑plaintext attacks (`encrypt6` lets you encrypt any file).
* With the pattern, you can replicate the keystream and decrypt the password.

---

## Under the hood: 8‑bit LFSR math & SUID path resolution

Before jumping into `/tmp`, notice the **two separate flaws** working together here: one in the stream cipher math, and one in how `encrypt6` resolves its keyfile path.

### 1. Additive stream cipher + tiny LFSR state space

`encrypt6` implements a character-wise additive stream cipher over uppercase letters (`A` = 0 to `Z` = 25), computing $C_i \equiv (P_i + K_i) \pmod{26}$. Unlike a one-time pad, $K_i$ comes from an **8‑bit Linear Feedback Shift Register (LFSR)** seeded by `keyfile.dat`. An 8‑bit register holds only $2^8 = 256$ states, and `0x00` is a fixed point under XOR feedback—capping the maximum cycle at $2^8 - 1 = 255$ bits. Grouping bits or reducing modulo 26 shrinks the observable character period further (around 30 chars here).

```
  +-----------------------------------------+
  |        8-bit LFSR (state: 8 bits)       |
  |  [b7][b6][b5][b4][b3][b2][b1][b0] ---> out bit
  |    ^          |       |       |         |
  |    +--- XOR <-+-------+-------+ (taps)  |
  +-----------------------------------------+
                       |
                       v (bits grouped / mapped mod 26)
  Plaintext P_i ---> ( + ) mod 26 ---> Ciphertext C_i
                       ^
                      K_i
```

Without a per-run **nonce or IV**, every invocation with the same `keyfile.dat` replays the exact same keystream $K_0, K_1, \dots$. Encrypting `'A'` ($P_i = 0$) gives $C_i \equiv K_i \pmod{26}$, turning `encrypt6` into a **chosen‑plaintext keystream oracle**.

### 2. Why the symlink trick works in the Linux VFS

`cat /krypton/krypton6/keyfile.dat` fails with `Permission denied`, because only `krypton7` can read it. Since `encrypt6` is **setuid (`SUID`)** `krypton7`, `execve()` sets the process's **effective UID (`euid`)** to `krypton7` while keeping `ruid` as `krypton6`, granting DAC read access.

Because `encrypt6` opens `"keyfile.dat"` via a **relative path**, the Linux VFS resolves it from the process `cwd` (`task_struct->fs`). Moving to a writable directory (`/tmp/kr6`) and symlinking `keyfile.dat` lets the SUID process read the protected file while writing `outA.txt` where `krypton6` has write access.

---

## Solution

### 1. Setup workspace

```bash
cd /tmp
mkdir -p kr6 && cd kr6
ln -s /krypton/krypton6/keyfile.dat .
```

*Why?* Working in `/tmp` is clean and safe; the symlink lets `encrypt6` read the original keyfile.

Running inside `/tmp/kr6` gives you write access for `outA.txt` while `encrypt6` still resolves `keyfile.dat` via the symlink.

![setup placeholder](/assets/images/krypton/level-6-to-7/setup.jpg)

---

### 2. Create a file of `'A'`s and encrypt (to leak the keystream)

```bash
python3 - <<'PY'
open('a.txt','w').write('A'*50)
PY

/krypton/krypton6/encrypt6 a.txt outA.txt
cat outA.txt
```

You should see a repeating keystream block (\~30 chars):

```
EICTDGYIYZKTHNSIRFXYCPFUEOCKRNEICTDGYIYZKTHNSIRFXY...
```

*Why?* With plaintext all `'A'`, ciphertext directly equals the keystream for each position.

Since `'A'` = `0`, 50 characters capture one full ~30‑char cycle plus overlap to verify the repeat boundary.

![A-experiment](/assets/images/krypton/level-6-to-7/a_experiment.jpg)

---

### 3. (Optional) Confirm with `'B'`s

```bash
python3 - <<'PY'
open('b.txt','w').write('B'*50)
PY

/krypton/krypton6/encrypt6 b.txt outB.txt
cat outB.txt
```

The pattern is identical but shifted by **+1** (classic Caesar-on-top behavior).

This confirms character-wise addition mod 26 (`E` → `F`, `I` → `J`) with zero chaining, autokey feedback, or per-run IV.

![B-experiment](/assets/images/krypton/level-6-to-7/b_experiment.jpg)

---

### 4. Decrypt the target file

Extract the keystream period and apply it to `krypton7`.

```bash
python3 - <<'PY'
import string

# 1) load keystream from 50 'A's
A = open('outA.txt').read().strip()

def find_period(s, lo=2, hi=60):
    for p in range(lo, min(hi, len(s)//2)+1):
        if s[:p] == s[p:2*p]:
            return p
    return None

period = find_period(A) or 30
keystream = A[:period]

# 2) decrypt krypton7
C = open('/krypton/krypton6/krypton7').read().strip()
plain = []
j = 0
for ch in C:
    if ch not in string.ascii_uppercase:
        plain.append(ch); continue
    shift = ord(keystream[j % period]) - ord('A')
    p = (ord(ch) - ord('A') - shift) % 26
    plain.append(chr(p + ord('A')))
    j += 1

print("PLAINTEXT:", ''.join(plain))
PY
```

Result:

```
PLAINTEXT: LFSRISNOTRANDOM
```

![decrypt placeholder](/assets/images/krypton/level-6-to-7/decrypt.jpg)

---

## Password

```
LFSRISNOTRANDOM
```

---

## Inspecting `encrypt6` & verifying the period

Before or alongside chosen-plaintext probing, standard ELF inspection utilities help verify how a binary behaves:

* **Static inspection (`strings`, `readelf`, `objdump`, `nm`)**: `strings /krypton/krypton6/encrypt6` surfaces hardcoded paths like `keyfile.dat`, while `objdump -d` and `readelf -s` / `readelf -l` show imported libc file/I/O symbols and the character-shift loop without executing the binary.
* **Why `ltrace` and `strace` fail on SUID binaries**: Attaching `ptrace` or `LD_PRELOAD` to a privileged process would let an unprivileged user hijack elevated execution, so the Linux kernel sets `AT_SECURE` and **drops SUID elevation** under a tracer. Under `strace`, `encrypt6` runs as plain `krypton6` and cannot open `keyfile.dat`. Use static disassembly plus black-box probing in `/tmp`.
* **Period sanity check in Python**: Confirm `find_period` didn't hit a false prefix match by checking `all(A[i] == A[i % period] for i in range(len(A)))` across all of `outA.txt` before decrypting `krypton7`.

---

## Troubleshooting

* **“Command 'import' not found”** → You pasted Python into bash. Run it via a **here‑doc**: `python3 - <<'PY' ... PY`.
* **No repeating pattern** in `outA.txt` → Ensure you encrypted **50× 'A'** from the same directory that has the `keyfile.dat` symlink.
* **Mixed case / spaces** → The mapping assumes **uppercase A–Z** only. Strip spaces/newlines when comparing.
* **Wrong plaintext** → Recreate `outA.txt` and rerun the decrypt step; verify `period` is around **30**.
* **“File exists” when linking** → Harmless. The symlink is already there; proceed.
* **Ciphertext longer than your keystream** → The keystream **repeats**; the code already indexes with modulo `period`.

---

## Hardening note: Stopping keystream reuse and SUID path tricks

Krypton Level 6 shows how two small design shortcuts combine into total plaintext recovery. Modern cryptographic and systems engineering eliminates this bug class at both layers:

1. **CSPRNGs + unique per-message nonces**: Modern AEAD stream ciphers (**ChaCha20-Poly1305**, **AES-GCM**) replace short-period linear registers with nonlinear primitives and require a **unique nonce/IV** per encryption. Even a strong stream cipher leaks $C_1 - C_2 = P_1 - P_2$ if a keystream is reused.
2. **No unauthenticated static-state oracles**: Letting untrusted callers encrypt chosen inputs under the same key and initial state exposes the raw keystream directly; AEAD tags also reject tampered ciphertexts.
3. **No relative paths in SUID binaries**: Privileged tools should never resolve secrets from a caller-controlled `cwd`. Prefer privilege-separated services over SUID, or open fixed root-owned paths via `openat()` with `O_NOFOLLOW`.

---

**Congrats 🎉** You just broke the weak stream cipher using chosen‑plaintext analysis and keystream repetition. Krypton solved up to **Level 7 (final)**!

---

![Cinema](/assets/images/advice/cinema.gif)

