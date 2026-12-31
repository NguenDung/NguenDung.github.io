---
title: "OverTheWire Leviathan — Level 3 → 4"
description: "A step by step tutorial for OverTheWire Leviathan Level 3 → 4."
pubDate: "2023-12-07"
slug: "overTheWire-Leviathan-Level-3-to-4"
category: "Linux"
series: "leviathan"
seriesOrder: 4
difficulty: "Beginner"
tags: ["overthewire", "linux", "priv-esc", "suid", "ltrace-strace", "ssh"]
officialUrl: "https://overthewire.org/wargames/leviathan/leviathan4.html"
comments: true
readingTime: 5
---

---

## Login

Log in as **leviathan3** using the password from Level 2 → 3.

```bash
ssh leviathan3@leviathan.labs.overthewire.org -p 2223
# password: f0n8h2iWLP
```

> Why? Each Leviathan level is a different UNIX user. To solve 3 → 4, you must be `leviathan3`.

---

## Task

There’s a **SUID** binary named `level3` in the home directory. Find the password for **leviathan4**.

---

## A little bit of Theory

* **SUID execution context:** Because `level3` has the `S_ISUID` bit set and is owned by `leviathan4`, running it normally causes the kernel's `execve(2)` loader to set the process's **effective UID** (`euid`) to `leviathan4` while keeping the **real UID** (`ruid`) as `leviathan3`. Once the password check passes, the binary aligns privileges and spawns `/bin/sh` with `leviathan4`'s permissions.
* **How `ltrace` hooks dynamic library calls:** Dynamically linked ELF binaries do not hardcode addresses inside `libc.so`; instead, they jump through **PLT (Procedure Linkage Table)** stubs backed by the **GOT (Global Offset Table)**. `ltrace` attaches via `ptrace(2)` and sets breakpoints on those PLT entries. Whenever `level3` calls `strcmp(s1, s2)`, `ltrace` pauses the process at the PLT boundary, reads the two pointer arguments according to the platform ABI (on 32-bit x86 `cdecl`, `[esp+4]` and `[esp+8]`; on x86_64 System V, `rdi` and `rsi`), and prints both NUL-terminated C strings.

```
level3 (.text) ──► call strcmp@plt ──► [ltrace ptrace hook] ──► libc strcmp(s1, s2)
                                              │
                                              └─ reads arg pointers (user_buf, .rodata secret)
```

* **Why `ltrace` works even on a SUID binary:** Under Linux, attaching `ptrace(2)` to a SUID executable suppresses privilege elevation (`euid` stays `leviathan3`). You cannot escalate *during* the `ltrace` session itself, so `whoami` inside a traced run would still say `leviathan3`—but because `level3` is readable (`-r-sr-x---`) and its hardcoded comparison string sits in its own `.rodata` section, `ltrace` still captures the `strcmp` arguments cleanly.
* **Newline detail in `fgets(3)`:** Reading stdin with `fgets(buf, size, stdin)` preserves the trailing `'\n'` from pressing **Enter** before writing the `'\0'` terminator. That is why the target string in `strcmp("test\n", "snlprintf\n")` includes `\n` at the end.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/ltrace.1.html" target="_blank" rel="noopener">`ltrace` — Linux man page</a>
* <a href="https://man7.org/linux/man-pages/man3/fgets.3.html" target="_blank" rel="noopener">`fgets(3)` — input buffering and newlines</a>
* <a href="https://en.wikipedia.org/wiki/Setuid" target="_blank" rel="noopener">`setuid` — Wikipedia</a>
* <a href="https://man7.org/linux/man-pages/man3/strcmp.3.html" target="_blank" rel="noopener">`strcmp(3)` manual</a>

---

## Solution

1. **List files and spot SUID binary**

   ```bash
   ls -la
   ```

   *Why?* We confirm `level3` is owned by `leviathan4` and has the SUID bit.

   ![inspect](/assets/images/leviathan/level-3-to-4/inspect.jpg)

2. **Run it once to see behavior**

   ```bash
   ./level3
   # Enter anything, e.g. Ahdiemoo1j
   ```

   *Why?* Baseline: it prompts for a password and prints “WRONG”.

   ![run](/assets/images/leviathan/level-3-to-4/run.jpg)

3. **Trace with `ltrace` to leak the real string**

   ```bash
   ltrace ./level3
   # when prompted, type: test
   ```

   *Why?* The trace shows `strcmp("test\n", "snlprintf\n")` → expected password is **snlprintf**.

   ![ltrace](/assets/images/leviathan/level-3-to-4/ltrace.jpg)

4. **Use the discovered password to get a subshell**

   ```bash
   ./level3
   Enter the password> snlprintf
   $ whoami
   leviathan4
   ```

   *Why?* SUID program spawns a shell running as **leviathan4**.

   ![shell](/assets/images/leviathan/level-3-to-4/shell.jpg)

5. **Read the real password from `/etc/leviathan_pass`**

   ```bash
   cat /etc/leviathan_pass/leviathan4
   ```

   *Why?* All level credentials live here.

   ![decrypt](/assets/images/leviathan/level-3-to-4/decrypt.jpg)

---

## Password

```
WG1egElCvO
```

---

## Companion tools: static vs. dynamic checks

`ltrace` is the fastest dynamic route here, though static tools or a debugger work just as well depending on the binary:

* **`strings ./level3` and `objdump -d -M intel ./level3`:** Running `strings` dumps printable ASCII sequences from `.rodata`, where literals like `"snlprintf"` and `"Enter the password> "` live in plaintext. Disassembling `main` (or the helper function) with `objdump` shows the exact address pushed right before `call strcmp@plt`, removing any guesswork if `strings` prints dozens of unrelated messages.
* **When `ltrace` beats `strings`:** If a program XOR-decodes or builds its expected password on the stack or heap at runtime instead of keeping a literal in `.rodata`, `strings` sees nothing—while `ltrace` (or a `gdb` breakpoint on `strcmp`) catches the already-decoded string right at the moment of comparison.

---

## Why hardcoded secrets fail (and what real auth looks like)

Embedding a password check inside a user-readable SUID binary violates a core systems-security principle: **code shipped to an untrusted user cannot hold a secret**.

* **Compiler mitigations do not hide `.rodata`:** Modern binary defenses—stack canaries, NX (non-executable stack), PIE/ASLR, and RELRO—protect against memory-corruption control-flow hijacking, not against someone reading or tracing legitimate `strcmp` operands. Stripping symbols (`strip`) removes function names like `do_stuff`, yet PLT stubs for `libc` functions (`fgets`, `strcmp`) and read-only strings remain intact.
* **How Linux authentication avoids this:** Real privilege-escalation utilities (`sudo`, `su`, PAM) never store a plaintext secret in the binary. Instead, credentials are stored as salted, memory-hard or slow cryptographic hashes (such as `yescrypt`, `bcrypt`, or `Argon2`) inside `/etc/shadow` with `0640`/`0000` permissions readable only by `root`, and authorization decisions rely on kernel-enforced UID/GID policies rather than an application-level string gate.

---

## Troubleshooting

* **`ltrace` shows no `strcmp`?** Make sure you’re tracing `./level3` directly (not through a shell wrapper). If a binary were statically linked (`file` reports `statically linked`), PLT hooks would not fire—use `gdb` or `objdump` instead.
* **Typed `snlprintf` but still “WRONG”?** Remember `fgets` includes the newline automatically when you press **Enter** — you just type `snlprintf` then hit Enter (no extra quotes or `\n` characters).
* **Subshell runs as `leviathan3` instead of `leviathan4`?** Make sure you exited `ltrace` and ran `./level3` normally; the kernel drops SUID privileges whenever `ptrace` is attached.
* **No subshell prompt (`$`) after success?** Try `whoami` anyway; some shells don’t change the prompt string.

---

## Copy-paste quick run

```bash
ssh leviathan3@leviathan.labs.overthewire.org -p 2223
# password: f0n8h2iWLP

ls -la                    # see SUID ./level3
ltrace ./level3           # strcmp(..., "snlprintf\n")

./level3                  # enter: snlprintf
whoami                    # → leviathan4
cat /etc/leviathan_pass/leviathan4
# → WG1egElCvO
```

---

**Congrats 🎉** You used **`ltrace`** to catch a lazy `strcmp` password check and escalated via **SUID**. On to **leviathan4**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
