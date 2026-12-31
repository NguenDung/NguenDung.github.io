---
title: "OverTheWire Behemoth — Level 0 → 1"
description: "A step by step tutorial for OverTheWire Behemoth Level 0 → 1."
pubDate: "2024-08-13"
slug: "overTheWire-Behemoth-Level-0-to-1"
category: "Pwn"
series: "behemoth"
seriesOrder: 1
difficulty: "Intermediate"
tags: ["overthewire", "pwn", "reverse-engineering", "ltrace-strace", "suid", "ssh"]
officialUrl: "https://overthewire.org/wargames/behemoth/behemoth1.html"
comments: true
readingTime: 5
---

## Login

```bash
ssh behemoth0@behemoth.labs.overthewire.org -p 2221
# password: behemoth0
```

> Why? Each Behemoth level is a separate UNIX user. To solve 0 → 1, you must log in as `behemoth0`.

---

## Task

There is a binary called **`/behemoth/behemoth0`**.
It is owned by `behemoth1` with the SUID bit set, meaning that when you satisfy its password check, it spawns a shell running with effective user ID (`euid`) `behemoth1`. Only `behemoth1` can read `/etc/behemoth_pass/behemoth1`.

Our mission: **discover the correct password**.

---

## A little bit of Theory

* **`ltrace`** intercepts and logs **dynamic library calls** invoked by an ELF binary at runtime (such as `printf`, `__isoc99_scanf`, `strcmp`, `puts`). Unlike `strace`, which traces Linux kernel system calls (`read`, `write`, `execve`), `ltrace` hooks calls crossing the binary's **Procedure Linkage Table (PLT)** into shared libraries like `libc.so.6`.
  It is especially effective when a program validates input against a constant string in user space.
* **Hardcoded string checks** in C often look like `strcmp(user_input, "secret") == 0`. Because both `char *` arguments pass through the dynamic library boundary into `libc`'s `strcmp`, `ltrace` dereferences and prints both strings right as the comparison runs.
* **Why `ltrace` can inspect an SUID binary—and why it drops SUID privileges:** When `behemoth0` launches a program under `ltrace`, `strace`, or `gdb`, the tracer attaches via `ptrace()`. During `execve()`, the Linux kernel checks for an active tracer (`LSM_UNSAFE_PTRACE` / `AT_SECURE`) and **ignores the SUID bit**, keeping `euid=behemoth0`. That safeguard stops an unprivileged user from attaching a debugger to a privileged process and patching its memory, while still letting you trace the program's library calls in user space:

```
Direct run:     behemoth0 --execve--> /behemoth/behemoth0 (SUID active     -> euid=behemoth1)
Under ltrace:   behemoth0 --ptrace--> /behemoth/behemoth0 (SUID suppressed -> euid=behemoth0)
```

  If `ltrace` is missing, static tools like `strings` or `objdump` can still uncover embedded literals.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/ltrace.1.html" target="_blank" rel="noopener">`ltrace` manual</a>
* <a href="https://man7.org/linux/man-pages/man3/strcmp.3.html" target="_blank" rel="noopener">`strcmp` manual</a>
* <a href="https://man7.org/linux/man-pages/man2/ptrace.2.html" target="_blank" rel="noopener">`ptrace(2)` manual</a>

---

## Solution

1. **Run the binary normally**

   ```bash
   cd /behemoth
   ./behemoth0
   Password: test
   Access denied..
   ```

   → It clearly expects a special password.

2. **Trace with `ltrace`**

   ```bash
   ltrace ./behemoth0
   ```

   Simplified output:

   ```
   printf("Password: ")
   __isoc99_scanf(...)
   strcmp("test", "eatmyshorts") = -1
   puts("Access denied..")
   ```

   👉 The password check is comparing against **`eatmyshorts`**. `strcmp` returns a non-zero value whenever two strings differ (`0` only on an exact byte-for-byte match), causing `main` to print `Access denied..`.

   Remember: because `ltrace` runs under `ptrace`, typing `eatmyshorts` *inside* `ltrace` would leave any spawned shell at `behemoth0` privileges. Always re-run `./behemoth0` directly without a tracer.

3. **Use the discovered password**

   ```bash
   ./behemoth0
   Password: eatmyshorts
   Access granted..
   whoami
   # behemoth1
   ```

   ✅ We are now running a child shell with `euid=behemoth1`.

4. **Grab the password for next level**

   ```bash
   cat /etc/behemoth_pass/behemoth1
   ```

   Output:

   ```
   aesebootiv
   ```

---

## Companion static checks: `strings`, `nm`, and `objdump`

Dynamic tracing with `ltrace` is fast, but you can verify the exact same behavior statically without executing the binary at all:

* `strings -n 6 /behemoth/behemoth0` scans printable ASCII sequences in `.rodata` (read-only data), surfacing string literals like `"Password: "`, `"Access granted.."`, and `"eatmyshorts"` when unobfuscated.
* `nm -D /behemoth/behemoth0` (or `readelf -s /behemoth/behemoth0`) lists imported dynamic symbols (`printf`, `__isoc99_scanf`, `strcmp`, `setreuid`, `system`/`execve`), confirming that the binary delegates comparison to `libc`.
* `objdump -d -M intel /behemoth/behemoth0` disassembles `.text` so you can see `call strcmp@plt` followed by `test eax, eax` controlling the branch to the shell spawn.

If a binary links `libc` statically or uses a custom character-by-character loop instead of `strcmp`, `ltrace` won't catch the comparison—making `objdump` or `gdb` essential.

---

## Password

```
aesebootiv
```

---

## Troubleshooting

* **`ltrace: command not found`** → fall back to static inspection: `strings /behemoth/behemoth0 | grep -i short` or disassemble `main` with `objdump -d -M intel /behemoth/behemoth0`.
* **No `strcmp` output appears** → `ltrace` prints calls lazily as code executes; enter a dummy guess and press Enter so execution reaches `strcmp`. If a binary forks a child process, pass `ltrace -f ./behemoth0`.
* **Still “Access denied”** → watch for trailing spaces or newline mismatches (`__isoc99_scanf("%s", ...)` stops at whitespace, whereas `fgets` keeps `\n`).
* **Permission denied reading `/etc/behemoth_pass/behemoth1`** → run `id` to confirm `euid` is `behemoth1`, and verify you did not enter the password inside an `ltrace` session (where `ptrace` strips SUID elevation).

---

## Defensive takeaway: Keep secrets out of binaries

Embedding a plaintext password inside an executable—even with stripped symbols—never provides confidentiality. Anyone who can run or read the binary can extract constants via `strings`, disassembly, or tracing `strcmp` across the PLT boundary.

In production systems software:

* **Verify against salted cryptographic hashes or system auth:** Credentials do not belong in `.rodata`. Store verifiers in `0600` protected configs hashed with a memory-hard KDF (Argon2id, scrypt) or delegate authentication to PAM (`pam_unix`).
* **Use constant-time comparisons for secret material:** Standard `strcmp()` short-circuits on the first mismatched byte, leaking length and prefix timing. For MACs, tokens, or digests, use constant-time helpers like `CRYPTO_memcmp()`.
* **Avoid SUID for credential gates:** Even execute-only permissions (`04711`) fail to prevent PLT tracing on normal dynamically linked binaries—modern Linux services isolate privileged operations behind daemons or Linux capabilities instead.

---

## Copy-paste quick run

```bash
cd /behemoth && ltrace ./behemoth0
# → reveals password "eatmyshorts"

echo eatmyshorts | ./behemoth0
whoami
cat /etc/behemoth_pass/behemoth1
```

---

**Congrats 🎉** You successfully leaked the hardcoded password using `ltrace`, escalated to **behemoth1**, and grabbed the next password!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

