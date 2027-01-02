---
title: "OverTheWire Leviathan — Level 6 → 7"
description: "A step by step tutorial for OverTheWire Leviathan Level 6 → 7."
pubDate: "2023-12-24"
slug: "overTheWire-Leviathan-Level-6-to-7"
category: "Linux"
series: "leviathan"
seriesOrder: 7
difficulty: "Beginner"
tags: ["overthewire", "linux", "priv-esc", "suid", "automation", "gdb", "ssh"]
officialUrl: "https://overthewire.org/wargames/leviathan/leviathan7.html"
comments: true
readingTime: 7
---

---

## Login

Log in as **leviathan6** using the password from Level 5 → 6.

```bash
ssh leviathan6@leviathan.labs.overthewire.org -p 2223
# password: szo7HDB88w
```

> Why? Each Leviathan level is a different UNIX user. To solve 6 → 7, you must be `leviathan6`.

---

## Task

There is a **SUID** binary in the home directory that expects a **4-digit code**. Find the correct code and read the password for **leviathan7**.

---

## Under the Hood: SUID, x86 Stack Frames & Protections

### Why GDB Can Inspect `leviathan6` (and Why Privileges Drop)
Just like `ltrace`, `gdb` attaches via `ptrace(2)`. Because `-r-sr-x---` gives group `leviathan6` read permission, `gdb` can decode `.text`, but `ptrace` triggers `AT_SECURE` and **disables SUID elevation** (`euid` stays `leviathan6`). That is why you extract the code inside `gdb`, exit, and then run `./leviathan6` directly from your shell to obtain `euid = leviathan7`.

### 32-bit x86 (`cdecl`) Stack Layout & Comparisons
In 32-bit x86 Linux binaries following the `cdecl` ABI, `main(int argc, char **argv)` anchors its stack frame with `%ebp`. Arguments sit at positive offsets (`+8(%ebp)` for `argc`, `+12(%ebp)` for `argv`), while local variables sit at negative offsets below `%ebp`:

```
High addresses
┌──────────────────────────────┐
│ argv, argc                   │  (+12(%ebp), +8(%ebp))
│ Return address               │  (+4(%ebp))
│ Saved %ebp                   │  (%ebp) ◄── Frame pointer
├──────────────────────────────┤
│ ...                          │
│ Expected code = 0x00001bd3   │  (-0xc(%ebp))
└──────────────────────────────┘
Low addresses (stack grows down)

atoi(argv[1]) ──► %eax ──► cmp %eax, -0xc(%ebp) ──► EFLAGS (ZF=1 if equal)
```

In AT&T syntax (`op source, destination`), `atoi@plt` parses `argv[1]` into an integer returned in `%eax`. The comparison `cmp %eax,-0xc(%ebp)` subtracts `%eax` from the 32-bit word at `-0xc(%ebp)` without modifying either operand, updating the CPU's `EFLAGS` register. When both match, the Zero Flag (`ZF`) becomes `1`, and the following conditional jump (`je` / `jne`) takes the privileged shell branch instead of printing `Wrong`.

### Compiler & OS Protections (ASLR, PIE, NX, Canaries, RELRO)
Notice `0x0804922a` sits near the classic 32-bit non-PIE load base (`0x08048000`). Modern toolchains layer four key mitigations:
* **PIE (`-fPIE -pie`) + ASLR:** Randomizes `.text`, stack (`0xffffd4cc`), heap, and library addresses per run (so you break on `*main+offset` instead of a fixed address; `gdb` disables ASLR for non-SUID targets by default).
* **NX (`PT_GNU_STACK`):** Marks stack/heap pages non-executable so injected shellcode cannot run.
* **Stack canaries (`-fstack-protector-strong`):** Places a guard word before saved `%ebp` and the return address to catch overflows before `ret`.
* **Full RELRO (`-Wl,-z,relro,-z,now`):** Resolves GOT entries (like `atoi@got`) at startup and marks them read-only.

None of these memory-corruption defenses hide logic in a readable binary.

### GDB Quick Reference

  * `gdb --args ./prog arg1` — start with arguments
  * `disassemble main` — view assembly of `main`
  * `break *0xADDR` — set a breakpoint at an address
  * `run`, then `info registers` — run to BP, view registers
  * `x 0xADDR` / `x/wx 0xADDR` — examine memory at address
  * `print/d 0xHEX` — print a hex value in decimal

**Further reading:**

* <a href="https://sourceware.org/gdb/current/onlinedocs/gdb/" target="_blank" rel="noopener">GDB manual</a>
* <a href="https://en.wikipedia.org/wiki/Setuid" target="_blank" rel="noopener">setuid overview</a>
* <a href="https://en.wikipedia.org/wiki/X86_assembly_language" target="_blank" rel="noopener">x86 assembly (AT\&T syntax)</a>

---

## Solution

1. **List the directory**

   ```bash
   ls -la
   ```

   *Why?* Confirm there’s a SUID binary and who owns it. Notice `-r-sr-x---` gives group `leviathan6` read (`r`) as well as execute (`x`) access, which means we can inspect its machine instructions directly.

   Example:

   ```
   -r-sr-x--- 1 leviathan7 leviathan6 7452 Aug 26  2019 leviathan6
   ```

   ![inspect](/assets/images/leviathan/level-6-to-7/inspect.jpg)

2. **Try the binary with a dummy code**

   ```bash
   ./leviathan6
   # usage: ./leviathan6 <4 digit code>

   ./leviathan6 0000
   # Wrong
   ```

   *Why?* Establish baseline behavior and argument format. Passing `0000` triggers `Wrong`, indicating the binary parses `argv[1]` and validates it immediately before escalating privileges.

   ![run](/assets/images/leviathan/level-6-to-7/run.jpg)

3. **Launch GDB with arguments**

   ```bash
   gdb --args ./leviathan6 0000
   ```

   *Why?* Passing `--args` supplies `0000` as `argv[1]` so `argc` passes the initial argument-count check and execution reaches the comparison inside `main`.

   ![gdb-start](/assets/images/leviathan/level-6-to-7/gdb-start.jpg)

4. **Disassemble `main` to find the compare**

   In GDB:

   ```
   (gdb) disassemble main
   ```

   Look for the sequence that parses your arg (often `atoi@plt`) and then a **`cmp`** against a constant on the stack (e.g., `cmp %eax,-0xc(%ebp)`), followed by a conditional jump.

   *Why?* `atoi@plt` is the PLT stub that calls `libc`'s `atoi` to turn your string into a 32-bit integer in `%eax`. The `cmp` instruction compares that parsed value against the local reference integer stored on the stack—which is the **correct code**.

   ![disassemble](/assets/images/leviathan/level-6-to-7/disassemble1.jpg)
   ![disassemble2](/assets/images/leviathan/level-6-to-7/disassemble2.jpg)

5. **Break at the `cmp` and run**

   ```
   (gdb) break *0x0804922a       # address of the cmp (from your disassembly)
   (gdb) run
   ```

   *Why?* Stopping right on `cmp` pauses execution at the exact moment both operands are live—your parsed input in `%eax` and the expected code at `-0xc(%ebp)`—without having to single-step through program startup.

   ![breakpoint](/assets/images/leviathan/level-6-to-7/breakpoint.jpg)

6. **Inspect registers and the compared value**

   ```
   (gdb) info registers
   # note EAX (your input after atoi)

   (gdb) print $ebp-0xc
   $1 = (void *) 0xffffd4cc

   (gdb) x/wx 0xffffd4cc
   0xffffd4cc:  0x00001bd3

   (gdb) print/d 0x00001bd3
   $2 = 7123
   ```

   *Why?* `x/wx` reads 4 bytes (`w`ord) in he`x` starting at `0xffffd4cc`, automatically accounting for x86 little-endian byte order. The integer stored at `-0xc(%ebp)` is `0x1bd3` = **7123** in decimal—that’s the unlock code. (Recall `%eax` holds `0` from `0000`.)

   ![inspect-values](/assets/images/leviathan/level-6-to-7/inspect-values.jpg)

7. **Use the code to get a SUID subshell**

   ```bash
   ./leviathan6 7123
   $ whoami
   leviathan7
   ```

   *Why?* Exiting `gdb` and running `./leviathan6 7123` directly from bash lets the kernel honor the SUID bit (`euid = leviathan7`), which carries over into the spawned shell.

   ![success](/assets/images/leviathan/level-6-to-7/success.jpg)

8. **Read the next password**

   ```bash
   cat /etc/leviathan_pass/leviathan7
   ```

   Output:

   ```
   qEs5Io5yM8
   ```

   ![decrypt](/assets/images/leviathan/level-6-to-7/decrypt.jpg)

---

## Password

```
qEs5Io5yM8
```

---

## Alternative Inspection: Static Disassembly (`objdump`) vs. Brute Force

You do not strictly need a live debugger to solve this level:

* **Static disassembly with `objdump`:** Running `objdump -d ./leviathan6` (or `objdump -d -M intel ./leviathan6` for `dst, src` Intel syntax) prints the `.text` section without executing the binary. You can locate the call to `atoi@plt`, read the immediate constant loaded into `-0xc(%ebp)` right above `cmp %eax,-0xc(%ebp)`, and convert it in Python (`int("0x1bd3", 16)`).
* **ELF header & mitigation checks:** `readelf -h ./leviathan6` confirms the 32-bit ELF type (`EXEC` vs. `DYN` for PIE), and `checksec --file=./leviathan6` (when installed) summarizes NX, stack canaries, PIE, and RELRO flags in one pass.
* **Why not brute-force?** A 4-digit space only has `10,000` values (`0000`–`9999`), so a loop could eventually stumble on `7123`. However, forking thousands of SUID processes is slow, noisy, and unnecessary when a 10-second `objdump` or `gdb` check recovers the constant in O(1).

---

## Troubleshooting

* **Your addresses differ** — That’s normal; use the addresses from *your* `disassemble main` output when setting the breakpoint.
* **`disassemble main` is paged** — Press `c` (continue without paging) or `q` then re-run `disassemble main`.
* **ASLR confusion** — The binary is SUID; you’re inspecting code addresses within the process. Always break at the exact address shown in your current session.
* **Intel vs. AT&T syntax confusion** — GDB defaults to AT&T syntax (`cmp src, dst` with `%` registers). Run `set disassembly-flavor intel` in GDB if you prefer `cmp dword ptr [ebp-0xc], eax`.
* **Got `leviathan6` instead of `leviathan7` inside GDB?** — The kernel disables SUID elevation under `ptrace`. Always `quit` GDB and run `./leviathan6 7123` directly from your normal shell.
* **`gdb` not found?** — It should be present on OTW boxes. If not, fall back to `objdump -d ./leviathan6` for static inspection.

---

## Defensive Takeaway: Hardcoded Secrets & Privilege Boundaries

Embedding a passcode inside a local SUID binary violates a core security assumption: **anything a local user can read, they can reverse-engineer**. Because `leviathan6` needs `r-x` permissions for normal dynamic loading and user inspection, `objdump`, `strings`, and `gdb` can all inspect `.text` and `.rodata`. Even stripping read permission (`-r-s--x---`, mode `4110`) to create an execute-only binary is fragile security by obscurity rather than a real boundary.

In production systems:
1. **Never embed plaintext credentials or magic numbers in binaries.** Authentication belongs in PAM, `sudo`, `polkit`, or a privileged daemon over a Unix socket verifying salted hashes (`Argon2id` / `scrypt`) from `0600` root-owned files.
2. **Minimize SUID exposure:** Prefer POSIX capabilities or `systemd` isolation over SUID binaries that spawn `/bin/sh`, dropping privileges (`setresuid`) as soon as possible.
3. **Ship modern exploit mitigations:** Build with `-fPIE -pie`, `-fstack-protector-strong`, `-D_FORTIFY_SOURCE=2`, and `-Wl,-z,relro,-z,now`.

---

## Copy-paste quick run

```bash
ssh leviathan6@leviathan.labs.overthewire.org -p 2223
# password: UgaoFee4li

cd ~
./leviathan6 0000      # → Wrong

gdb --args ./leviathan6 0000
(gdb) disassemble main
# find the cmp %eax,-0xc(%ebp) (addresses vary)
(gdb) break *0x0804922a
(gdb) run
(gdb) info registers
(gdb) print $ebp-0xc
(gdb) x/wx 0xADDRESS   # value like 0x00001bd3
(gdb) print/d 0x00001bd3
# → 7123
(gdb) quit

./leviathan6 7123
whoami                         # → leviathan7
cat /etc/leviathan_pass/leviathan7
# → qEs5Io5yM8
```

---

**Congrats 🎉** You reversed a SUID binary with **GDB**, extracted the hidden compare value, and finished **Leviathan**. GG!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/automation/sui.gif)
