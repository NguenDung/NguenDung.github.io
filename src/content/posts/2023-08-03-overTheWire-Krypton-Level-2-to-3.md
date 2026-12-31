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
readingTime: 7
---

## Login

Log in as **krypton2** using the password from Level 1 → 2.

```bash
ssh krypton2@krypton.labs.overthewire.org -p 2231
# password: ROTTEN
```

> Why? Each level is a different UNIX user. As `krypton2`, you can read the `krypton3` ciphertext file and execute the `encrypt` binary, while Linux permissions block you from reading `keyfile.dat` directly.

## Task

![Task placeholder](/assets/images/krypton/level-2-to-3/task.jpg)

This level uses a classic **Caesar cipher**. The setuid helper `encrypt` (owned by `krypton3`) looks for a **keyfile** in your **current working directory**. Create a workspace in `/tmp`, link the keyfile there, and make sure **krypton3** can access your directory.

## Chosen-Plaintext Crypto & SUID Execution Mechanics

### 1. Caesar Shift Math & Chosen-Plaintext Recovery

* A **Caesar** (shift) cipher rotates letters by a fixed key $k \in \{0, \dots, 25\}$: $E_k(x) = (x + k) \bmod 26$ (for instance, `A` → `B` when $k=1$).
* Because `encrypt` acts as an **encryption oracle**—it encrypts arbitrary plaintext you supply using the secret `keyfile.dat`—this level is vulnerable to a **Chosen-Plaintext Attack (CPA)**. Encrypting `A` (index `0`) directly leaks $E_k(0) = k$, recovering the key in a single query.
* To *decrypt* when the *encryption* key is $k$, you apply the additive inverse modulo 26: $D_k(y) = (y + (26 - k)) \bmod 26$.

### 2. How Linux SUID, `execve()`, and VFS Permissions Interact
Even though `keyfile.dat` is unreadable to `krypton2`, the mode on `encrypt` (`-rwsr-x---`) includes the **Set-User-ID (`s`, `S_ISUID`)** bit:

```text
Shell process (ruid = krypton2, euid = krypton2)
  │
  └─ execve("/krypton/krypton2/encrypt", ...)
       │  Kernel sees S_ISUID on inode + owner (krypton3)
       │  Sets euid = krypton3, suid = krypton3, AT_SECURE = 1
       ▼
encrypt running (ruid = krypton2, euid = krypton3)
  ├─ open("encrypt.txt") ──► $TMPDIR (chmod 777) ──► readable
  ├─ open("keyfile.dat") ──► symlink in $TMPDIR ──► /krypton/krypton2/keyfile.dat
  │                          (VFS checks target inode against euid=krypton3 → ALLOWED)
  └─ open("ciphertext")  ──► creates output inside $TMPDIR (requires w+x on $TMPDIR)
```

Three kernel rules explain every step in the walkthrough below:
1. **`euid` vs. `ruid`:** During `execve()`, the kernel keeps your Real UID (`krypton2`) but elevates your Effective UID (`euid`) to `krypton3`. Every `open()` syscall inside `encrypt` is evaluated by the Linux Virtual File System (VFS) against `euid=krypton3`.
2. **Relative path resolution (`cwd`):** When `encrypt` opens `"keyfile.dat"` and `"ciphertext"` without leading slashes, the kernel resolves both paths relative to the process's **Current Working Directory (`cwd`)**—inherited from your shell. Since `/krypton/krypton2` does not let you create `ciphertext` there, you move `cwd` into `/tmp`.
3. **Why `chmod 777 .` is necessary on `$TMPDIR`:** `mktemp -d` creates directories with restrictive mode `0700` (`drwx------`) owned by `krypton2`. Because `krypton3` is an unprivileged user (not `root` / `CAP_DAC_OVERRIDE`), `euid=krypton3` fails the VFS `inode_permission()` check to traverse (`x`) or create `ciphertext` (`w`) inside a `0700` directory owned by `krypton2`. Opening permissions with `chmod 777 .` lets `euid=krypton3` traverse the directory, follow the symlink to `/krypton/krypton2/keyfile.dat`, and write `ciphertext`.

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Caesar_cipher" target="_blank" rel="noopener">Caesar cipher</a>
* <a href="https://man7.org/linux/man-pages/man2/execve.2.html" target="_blank" rel="noopener">execve(2) — Linux manual page (SUID & AT_SECURE)</a>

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

   *Why?* `encrypt` runs with `euid=krypton3` and must be able to traverse your working directory (`x`), read the target of the `keyfile.dat` **symlink**, and write the resulting `ciphertext` file (`w`). Because `mktemp -d` defaults to `0700` for safety, `chmod 777 .` opens traversal and write access for `krypton3`.

3. **Derive the shift key using a known plaintext**

   ```bash
   echo "AAAAA" > encrypt.txt
   /krypton/krypton2/encrypt encrypt.txt
   ls -la
   cat ciphertext
   # → MMMMM
   ```

   *Why?* Encrypting `'AAAAA'` lets you measure the shift directly: **A → M** means the encryption key is **12** (`A` is index 0 and `M` is index 12, or A=1 → M=13 ⇒ +12). Sending five identical letters also confirms the shift is constant across positions rather than a polyalphabetic cipher.

   ![encrypt placeholder](/assets/images/krypton/level-2-to-3/encrypt.jpg)

4. **Compute the decryption key and decode the target file**

   * Decryption key = `26 - 12 = 14` (verifying: $12 + 14 = 26 \equiv 0 \pmod{26}$).
   * A shift of 14 corresponds to `tr 'A-Za-z' 'O-ZA-No-za-n'`, because the 14th letter after `'A'` (index 0) is `'O'` (index 14).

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

## Inspecting the Binary & Debugging SUID Behavior

Because `-rwsr-x---` grants read and execute permission (`r-x`) to the `krypton2` group, you can inspect the `encrypt` ELF statically with standard binutils without needing `krypton3` ownership:

```bash
file /krypton/krypton2/encrypt
strings /krypton/krypton2/encrypt
readelf -s /krypton/krypton2/encrypt
```

* **Static inspection (`strings`, `readelf`, `objdump`):** Helps locate embedded filename strings (such as `keyfile.dat` and `ciphertext`) and imported libc file-I/O symbols without executing the binary. Running `checksec` on modern ELF builds also reports whether stack canaries, NX (non-executable stack), PIE (Position-Independent Executable), and Partial/Full RELRO were enabled at compile time.
* **Why `ltrace` / `strace` / `gdb` behave differently on SUID binaries:** When an unprivileged user attaches `ptrace` (used by `gdb`, `strace`, and `ltrace`) to a SUID executable, the Linux kernel refuses the `euid` elevation so a tracer cannot inject code into a higher-privileged process. If you run `ltrace /krypton/krypton2/encrypt encrypt.txt` as `krypton2`, it executes with `euid=krypton2`, fails to open `keyfile.dat` (`EACCES`), and can mislead you unless you remember that kernel safeguard.

## Password

```
CAESARISEASY
```

**Troubleshooting**

* **`Permission denied` / `No such file`** → Ensure you ran `chmod 777 .` in `/tmp/...` and created the **symlink** `keyfile.dat` in the *same* working directory where you run `encrypt`. Running `ls -ld .` should show `drwxrwxrwx` (or at least `o+wx`).
* **Empty / wrong `ciphertext`** → Re-run `encrypt` from the directory containing both `encrypt.txt` and the symlinked `keyfile.dat`. Verify `keyfile.dat` points to the absolute path `/krypton/krypton2/keyfile.dat`, not a broken relative path.
* **Wrong plaintext** → Double‑check the `tr` mapping uses **O-ZA-N** (shift 14), not ROT13.
* **Directory cleaned** → `/tmp` may be wiped periodically; just re‑create with `mktemp -d`.
* **Symlink restrictions on newer kernels** → Linux kernels with `fs.protected_symlinks=1` block following symlinks inside world-writable *sticky* directories (like `/tmp` itself) when the symlink owner differs from the directory owner—another good reason to work inside your own `mktemp -d` subdirectory rather than directly in `/tmp`.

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

## Hardening Lens: Why SUID + Relative Paths + Deterministic Oracles Fail

Three separate design flaws combine in this level, and modern Linux engineering eliminates all of them:

1. **SUID binaries trusting `cwd` or relative paths:** A privileged binary that opens `"keyfile.dat"` or writes `"ciphertext"` in an attacker-controlled directory is vulnerable to symlink redirection, hardlink swaps, and TOCTOU (time-of-check to time-of-use) races. Hardened systems avoid SUID entirely in favor of least-privilege daemons over UNIX sockets, granular POSIX capabilities (`CAP_*`), `openat()` with `O_NOFOLLOW`, and hardcoded absolute paths under root-owned directories.
2. **`AT_SECURE` and environment scrubbing:** The kernel sets `AT_SECURE=1` in the auxiliary vector on SUID `execve()` so `ld.so` ignores `LD_PRELOAD` and `LD_LIBRARY_PATH`, blocking library injection—though defensive code still avoids `system()` / `PATH`-dependent helpers and drops privileges early.
3. **Deterministic encryption oracle & compiler mitigations:** Exposing an unauthenticated deterministic oracle leaks keys under a single chosen-plaintext query; modern cryptography uses nonce-based AEAD ciphers instead. Meanwhile, modern compiler flags (`-fstack-protector-strong`, `-fPIE -pie`, `-Wl,-z,relro,-z,now`, NX, and ASLR) ensure that even if a privileged helper had a memory-safety bug, turning it into code execution is sharply constrained.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

