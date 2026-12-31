---
title: "OverTheWire Leviathan — Level 1 → 2"
description: "A step by step tutorial for OverTheWire Leviathan Level 1 → 2."
pubDate: "2023-11-26"
slug: "overTheWire-Leviathan-Level-1-to-2"
category: "Linux"
series: "leviathan"
seriesOrder: 2
difficulty: "Beginner"
tags: ["overthewire", "linux", "priv-esc", "suid", "ltrace-strace", "ssh"]
officialUrl: "https://overthewire.org/wargames/leviathan/leviathan2.html"
comments: true
readingTime: 6
---

---

## Login

Log in as **leviathan1** using the password from Level 0 → 1.

```bash
ssh leviathan1@leviathan.labs.overthewire.org -p 2223
# password: 3QJ3TgzHDq
```

> Why? Each Leviathan level is a different UNIX user. To solve 1 → 2, you must be `leviathan1`.

---

## Challenge Scope

OTW says there is a **SUID binary** in the home directory of `leviathan1`.
Your goal: inspect how it validates access and use it to obtain the password for **leviathan2**.

---

## Binary Internals: SUID `execve()`, PLT/GOT, and `ltrace` vs `strings`

* **SUID bit (`04750`) in the kernel:** When a file shows `r-sr-x---` owned by `leviathan2` and group `leviathan1`, the `s` in the owner execute slot represents the setuid bit (`04000`). On a normal `execve()`, the Linux kernel replaces the process's executable image while keeping your Real UID (**`ruid`**) and Effective UID (**`euid`**) equal to `leviathan1`. When the SUID bit is set and the filesystem is not mounted `nosuid`, `execve()` elevates **`euid`** (and Saved Set-UID) to `leviathan2`, allowing the binary—and any child shell it spawns—to read files owned by `leviathan2` such as `/etc/leviathan_pass/leviathan2`.
* **How `ltrace` intercepts library calls:** Dynamically linked ELF binaries do not hardcode the memory addresses of `libc` functions like `printf`, `getchar`, or `strcmp`. Instead, calls go through stubs in the **Procedure Linkage Table (PLT)** backed by the **Global Offset Table (GOT)**. `ltrace` attaches to the target process via `ptrace()` and sets breakpoints on those PLT stubs, printing the function name and decoded arguments straight from the ABI registers/stack (under x86/x86-64 System V calling conventions) before `libc` executes them.
* **Why `ltrace` drops SUID—and why it still solves this level:** For security, the Linux kernel intentionally **ignores the SUID bit** whenever an unprivileged user traces a binary with `ptrace` (otherwise anyone could attach `gdb` or `ltrace` to `passwd` or `sudo` and hijack execution as root). Under `ltrace ./check`, the process runs with `euid=leviathan1`, *not* `leviathan2`—it only leaks `"sex"` because the comparison string is compiled directly into the binary's read-only data (`.rodata`) in user space. Once you have the secret, running `./check` normally restores SUID elevation to `leviathan2`.

```text
Normal run (./check):
  execve() sees SUID + no ptrace ──▶ euid=leviathan2 ──▶ "sex" spawns leviathan2 shell

Traced run (ltrace ./check):
  ptrace attached ──▶ kernel clears SUID (euid=leviathan1)
                  ──▶ PLT hook catches strcmp("134", "sex") in user space
```

* **Why default `strings` missed `"sex"`:** GNU `strings` defaults to a minimum sequence length of **4** printable characters (`-n 4`). Because `"sex"` is only 3 bytes long, `strings check` silently skips it while printing longer prompts like `password:` and `Wrong password, Good Bye ...`. Notice also in the `ltrace` output that typing `1341232` only triggered three `getchar()` calls (`'1'`, `'3'`, `'4'`) before `strcmp("134", "sex")`—the program reads a fixed 3-character buffer and ignores the remaining bytes.

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Setuid" target="_blank" rel="noopener">setuid (Wikipedia)</a>
* <a href="https://man7.org/linux/man-pages/man1/ltrace.1.html" target="_blank" rel="noopener">ltrace — Linux man page</a>
* <a href="https://man7.org/linux/man-pages/man2/ptrace.2.html" target="_blank" rel="noopener">ptrace(2) — Linux man page</a>

---

## Walkthrough

1. **Explore the directory**

   ```bash
   ls -la
   ```
   *Why?* `r-s` on the owner means SUID; executing `check` will run as **leviathan2**.

   Look for a SUID binary:

   ```
   -r-sr-x--- 1 leviathan2 leviathan1 15084 Aug 15 13:17 check
   ```

   ![inspect](/assets/images/leviathan/level-1-to-2/inspect.jpg)


---

2. **Run the binary once**

   ```bash
   ./check
   password: test
   Wrong password, Good Bye ...
   ```
    *Why?* Confirms it asks for a password and exits on failure.

   ![run](/assets/images/leviathan/level-1-to-2/run.jpg)


---

3. **Try `strings` for quick wins**

   ```bash
   strings check
   ```
      *Why?* Not all binaries keep secrets as plaintext—so we escalate to tracing.

   You’ll see things like `password:`, `Wrong password, Good Bye ...`, `strcmp`, etc., but **no plaintext secret**.

   ![strings](/assets/images/leviathan/level-1-to-2/strings.jpg)


---

4. **Trace with `ltrace` to catch `strcmp`**

   ```bash
   ltrace ./check
   ```

   Type any guess (e.g., `1341232`) and watch the trace:

   ```
   printf("password: ")                              = 10
   getchar(... )                                     = '1'
   getchar(... )                                     = '3'
   getchar(... )                                     = '4'
   strcmp("134", "sex")                              = -1
   puts("Wrong password, Good Bye ...")              = 29
   +++ exited (status 0) +++
   ```
   *Why?* `ltrace` reveals the exact argument passed to `strcmp`, which is the expected password.

   → The program compares our input to **"sex"**.

   ![ltrace](/assets/images/leviathan/level-1-to-2/ltrace.jpg)


---

5. **Use the discovered password**

   ```bash
   ./check
   password: sex
   $ whoami
   leviathan2
   ```
   *Why?* The SUID binary spawned a subshell running as **leviathan2**.

   ![shell](/assets/images/leviathan/level-1-to-2/shell.jpg)

---

6. **Read the actual level password**

   All level passwords live in `/etc/leviathan_pass/`.

   ```bash
   cat /etc/leviathan_pass/leviathan2
   ```
   *Why?* On Leviathan, the definitive credential is in this path; the SUID shell gives you permission to read it.

   Output:

   ```
   NsN1HwFoyN
   ```

   ![decrypt](/assets/images/leviathan/level-1-to-2/decrypt.jpg)

---

## Alternative Inspection: `strings -n 3`, `objdump`, and `readelf`

If `ltrace` were unavailable or the binary were stripped/statically linked, static inspection tools quickly reveal the same behavior without running the program:

* **`strings -n 3 check`** — lowers the minimum printable string length from 4 to 3 characters, surfacing short constants like `"sex"` straight out of `.rodata`.
* **`objdump -d -M intel check`** — disassembles the `.text` section so you can trace `main()` directly: you can see the 3-iteration `getchar@plt` loop, the stack buffer layout, the `strcmp@plt` call, and the `setreuid` / shell invocation on success.
* **`readelf -s check` or `nm -D check`** — lists imported dynamic symbols (`printf`, `getchar`, `strcmp`, `puts`, `system`) so you know immediately which `libc` calls to look for before running `ltrace` or `gdb`.
* **`checksec --file=check`** — inspects which binary hardening flags (NX, Stack Canary, PIE, RELRO) were enabled at compile time.

---

## Hardening & Compiler Mitigations: What Protects What

It is useful to separate **memory-corruption defenses** from **logic and secret-management flaws**:

* **What modern compiler protections do:** Standard builds today enable **NX** (non-executable stack), **Stack Canaries** (`-fstack-protector-strong`), **PIE + ASLR** (randomizing code and library base addresses on every execution), and **Full RELRO** (`-Wl,-z,relro,-z,now`, locking GOT entries read-only after startup). Here, the binary already avoids classic stack overflow by reading only 3 bytes via `getchar()`, and those mitigations block control-flow hijacking if a buffer bug existed.
* **Why they do not stop this leak:** Compiler flags cannot hide a hardcoded secret inside a readable (`r-sr-x---`) binary. Static `.rodata` bytes remain visible to `strings -n 3` or `objdump`, and dynamic calls remain visible to `ltrace` because PLT tracing inspects arguments in user space before `strcmp` runs. (For SUID binaries, the dynamic linker `ld.so` also sets `AT_SECURE`, stripping `LD_PRELOAD` and `LD_LIBRARY_PATH` so attackers cannot inject a fake `strcmp`, and the kernel blocks `ptrace` privilege retention—yet neither prevents reading a secret compiled directly into the executable.)
* **The defensive fix:** Never embed passwords or credentials in client-side or SUID binaries (**CWE-798**). If privilege elevation is needed, validate the caller's identity via kernel-verified credentials (such as `getuid()` / PAM / scoped `sudo` rules) rather than a shared string comparison, and avoid spawning an interactive shell from a privileged binary altogether.

---

## Password

```
NsN1HwFoyN
```

---

## Troubleshooting

* **`ltrace` shows nothing?** Make sure you’re tracing `./check` directly, not via a shell wrapper.
* **Only gibberish from `strings`?** That’s normal; `ltrace` is the key here.
* **Didn’t get a subshell?** You must type the exact string `sex` when `./check` prompts.

---

## Copy-paste quick run

```bash
ssh leviathan1@leviathan.labs.overthewire.org -p 2223
# password: 3QJ3TgzHDq

ls -la                 # spot SUID ./check
ltrace ./check         # reveals strcmp(..., "sex")
./check
password: sex          # get subshell as leviathan2
whoami                 # → leviathan2
cat /etc/leviathan_pass/leviathan2
# → NsN1HwFoyN
```

---

**Congrats 🎉** You traced a **SUID** binary's dynamic PLT calls with **`ltrace`** to expose a hardcoded `strcmp` comparison—and saw why `strings` missed a 3-byte secret and why `ptrace` drops SUID elevation until you run `./check` normally. On to **leviathan2**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)


