---
title: "OverTheWire Maze — Level 8 → 9"
description: "A step by step tutorial for OverTheWire Maze Level 8 → 9."
pubDate: "2025-04-13"
slug: "overTheWire-Maze-Level-8-to-9"
category: "Reverse Engineering"
series: "maze"
seriesOrder: 9
difficulty: "Advanced"
tags: ["overthewire", "reverse-engineering", "ctf", "ssh", "shellcode"]
officialUrl: "https://overthewire.org/wargames/maze/maze9.html"
comments: true
readingTime: 5
---

## Login

You finish this level using the **maze8** account (from the previous post). There’s no new binary to exploit.

```bash
ssh maze8@maze.labs.overthewire.org -p <PORT>
# password: jopieyahng
```

> On the server you won’t find a `/maze/maze9` binary. Level 9 is just the epilogue page.

---

## Task

There isn’t an exploitable program for Level 9. The official page simply congratulates you for completing Maze.

---

## A little bit of Theory

Nothing to reverse here — Level 9 serves as a **wrap-up checkpoint**. If you made it through Level 8 (format-string → GOT overwrite → shellcode), you’ve already covered the core ideas the series wanted to teach:

* Classic overflows (stack, struct/offsets)
* Env-backed shellcode & NOP sleds
* Race conditions and ELF header games
* Shared-memory / self-modifying code quirks
* Format-string primitives (`%x`, `%n`, `%hn`) and GOT hijack

That’s basically the “swimming in memory” the epilogue hints at.

Stepping back across the series, every challenge in Maze tests a specific seam between the Linux kernel, the ELF dynamic linker, and the x86/x86-64 ABI:

1. **SUID privilege boundaries inside `execve(2)`:** Each `/maze/mazeN` challenge uses a setuid executable (`4750` or `4755`). When your shell invokes `execve`, the kernel's ELF loader (`fs/binfmt_elf.c`) checks the file's `st_uid` and setuid bit, elevates the process's effective UID (`euid`) and saved set-UID (`suid`) to the target level, and passes `AT_SECURE=1` in the auxiliary vector. Because glibc's dynamic linker (`ld.so`) honors `AT_SECURE`, it strips `LD_PRELOAD` and `LD_LIBRARY_PATH` across the trust boundary — forcing exploitation through internal memory corruption, TOCTOU file races, or user-controlled `envp` data instead of loader injection.
2. **Process address space, `envp`, and shellcode staging:** Before jumping to `_start`, `execve` copies `argv`, environment strings (`SC=...`), and the auxiliary vector onto the top of the user stack. When a binary is built with an executable stack (`PT_GNU_STACK` marked `RWE`), placing machine code inside an environment variable creates a high-memory payload buffer, while a NOP sled absorbs small alignment shifts across shells or debuggers.
3. **ELF lazy binding and GOT/PLT indirection:** Dynamically linked binaries resolve external `libc` functions lazily through the Procedure Linkage Table (`.plt`) and Global Offset Table (`.got.plt`). On the first call to `printf` or `exit`, the `.plt` stub jumps through `.got.plt` to `_dl_runtime_resolve`, which patches the `.got.plt` entry with the resolved `libc` address. Under Partial RELRO (or no RELRO), `.got.plt` stays writable (`RW-`), so a format-string write primitive (`%n` or `%hn`) can overwrite a single table slot and hijack control flow on the next library call:

```text
Caller (.text) ──▶ call exit@plt (.plt, R-X)
                         │
                         ▼
                   jmp *GOT[exit] (.got.plt, RW-)
                         │
         ┌───────────────┴───────────────┐
         ▼ (normal: resolved)            ▼ (overwritten via %n / %hn)
   libc exit()                     env shellcode / controlled target
```

4. **Dynamic inspection boundaries (`strace`, `ltrace`, `gdb`):** Each runtime tool hooks a different layer. `strace` uses `ptrace` to log kernel syscalls (`openat`, `access`, `shmat`, `execve`), `ltrace` intercepts dynamic library calls at PLT boundaries, and `gdb` exposes CPU registers, stack frames (`EBP`/`ESP` or `RBP`/`RSP`), and virtual memory layouts (`info proc mappings`). Note that the Linux kernel silently ignores setuid elevation whenever an unprivileged user attaches `ptrace`, so live debugging is done on an unprivileged copy or after inspecting static offsets.

### Companion inspection tools

Before spawning a debugger, static ELF tools reveal exact addresses and mitigations directly from the binary:

* **`readelf -r` and `readelf -S`**: Lists `.got.plt` relocation offsets (`R_386_JUMP_SLOT` / `R_X86_64_JUMP_SLOT`) and section permission flags so you can verify which targets are writable.
* **`readelf -l`**: Prints program headers — showing whether `GNU_STACK` is `RWE` (executable) or `RW` (non-executable) and whether `GNU_RELRO` is present.
* **`objdump -d -M intel` and `checksec`**: Disassembles PLT stubs cleanly and summarizes ASLR/PIE/NX/canary/RELRO protections in a single pass.

---

## Solution

1. **Confirm completion**
   Visit the official Level 9 page (link in the nav above). You’ll see the “Well done!” message — there’s no additional credential to fetch and no binary to run.

2. **Clean up (optional)**
   Remove any temp files or symlinks you created during prior levels under `/tmp`, and unset your helper environment vars:

   ```bash
   unset SC
   ```

3. **Archive your notes & payloads**
   Keep your one-liners, PoCs, and payload generators; they’re great references for future pwnables.

---

## Troubleshooting quick tips

* If you’re expecting a `/maze/maze9` binary: there isn’t one. Level 8 was the last technical challenge.
* If you kept background listeners or symlink spammers running from older levels, check with `ps` and kill them to avoid noise while exploring other games.
* When re-testing Maze payloads in a local VM, remember that `gdb` shifts stack and `envp` addresses slightly compared to direct shell execution because it injects `LINES`, `COLUMNS`, and a full path in `argv[0]`. Also keep track of ABI differences when moving to 64-bit targets: 32-bit x86 passes function arguments on the stack, whereas x86-64 System V passes the first six arguments in `rdi`, `rsi`, `rdx`, `rcx`, `r8`, and `r9` before spilling onto the stack, shifting `%x`/`%n` parameter offsets.

---

## How modern compilers & Linux mitigate Maze-era bugs

Maze intentionally builds binaries with permissive defaults so each bug class is clear in isolation. On modern Linux distributions compiled with standard GCC/Clang hardening flags, almost every primitive from Maze 0–8 is neutralized by default:

* **Full RELRO (`-Wl,-z,relro,-z,now`):** Forces `ld.so` to resolve all dynamic symbols eagerly at startup and `mprotect` `.got` and `.got.plt` read-only before `main` runs. Overwriting a GOT entry with `%n` causes an immediate `SIGSEGV`.
* **NX + ASLR + PIE (`-fPIE -pie`, non-executable `PT_GNU_STACK`, `kernel.randomize_va_space = 2`):** Hardware page-table NX bits block executing bytes on the stack or in `envp`, while ASLR and PIE randomize stack, `libc`, and `.text` base addresses per `execve` — breaking fixed NOP-sled guesses and hardcoded GOT targets.
* **Stack Canaries (`-fstack-protector-strong`):** Places a per-process random guard word from thread-local storage (`gs:0x14` on x86 / `fs:0x28` on x86-64) ahead of the saved frame pointer and return address, aborting via `__stack_chk_fail` before `ret` executes.
* **Format-string hardening (`-Wformat -Wformat-security`, `-D_FORTIFY_SOURCE=2`):** Flags non-literal format strings at compile time and routes calls through glibc's `__printf_chk`, which aborts if `%n` appears in a writable format string.
* **Kernel symlink & hardlink protections (`fs.protected_symlinks = 1`, `fs.protected_hardlinks = 1`):** Blocks classic `/tmp` symlink races in sticky world-writable directories; combined with `O_NOFOLLOW` and descriptor-relative calls (`openat(2)`, `fstat(2)`), this removes TOCTOU path-resolution gaps.

---

## Wrapping up Maze

That’s a wrap for **Maze** 🎉

Across Levels 0 through 8, you worked through controlled reads/writes, shellcode staging, GOT/PLT hijacking, TOCTOU race windows, and ELF structure quirks — core mechanics that carry directly into modern binary auditing and harder wargames.

**Next adventures:**

* [Narnia](https://overthewire.org/wargames/narnia/) — more binary exploitation
* [Utumno](https://overthewire.org/wargames/utumno/) — trickier race conditions & memory games
* Labs: [TryHackMe](https://tryhackme.com/) / [Hack The Box](https://www.hackthebox.com/)

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
