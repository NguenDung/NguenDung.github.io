---
title: "Root-Me — ELF x86 Format String Bugs & Fortify Source Checks"
description: "Auditing printf-family calls with static analysis and -Werror=format-security — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-03-30"
slug: "rootme-elf-x86-format-string-defensive-review"
category: "Pwn"
series: "rootme"
seriesOrder: 10
difficulty: "Intermediate"
tags: ["rootme", "pwn", "format-string", "mitigations"]
officialUrl: "https://www.root-me.org/"
featured: false
comments: true
readingTime: 4
---

Konbanwa, Hoshiyomis — **SuiiKawaii** here! ☄️✨ Today we are reviewing **ELF x86 Format String Bugs & Fortify Source Checks**, a classic Root-Me App-System topic that shows why passing user-controlled strings straight into `printf()` turns a harmless logging call into an arbitrary memory read/write primitive—and how modern toolchains catch it before deployment.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## How Uncontrolled Format Strings Read & Write Memory

In C, variadic functions like `printf`, `fprintf`, `snprintf`, and `syslog` rely on the first argument—the format string—to know how many additional arguments to pull from the stack (in 32-bit x86 `cdecl`) or registers/stack (in x86-64 System V ABI). Because `printf` cannot inspect the caller's actual argument count at runtime, a missing `"%s"` specifier lets user input control how `printf` walks the stack:

```c
#include <stdio.h>

void log_banner_vulnerable(const char *user_input) {
    /* BUG: user_input is interpreted as the format specification */
    printf(user_input);
}

void log_banner_safe(const char *user_input) {
    /* FIX: literal format string prevents specifier injection */
    printf("%s", user_input);
}
```

When `user_input` contains format specifiers (`%x`, `%p`, `%s`, or `%n`), `printf` reads successive 32-bit words directly above its return address on the stack—or worse, writes the byte count printed so far to an address pulled from the stack via `%n`.

---

## Binary Triage & 32-bit x86 Stack Layout

In a Root-Me 32-bit ELF audit, start by inspecting binary metadata, mitigations, and the disassembly around `printf@plt` inside an isolated lab container:

```text
$ file ./fmt_audit_32
./fmt_audit_32: ELF 32-bit LSB executable, Intel 80386, version 1 (SYSV), dynamically linked, not stripped

$ checksec --file=./fmt_audit_32
    RELRO           STACK CANARY      NX            PIE             FORTIFY
    Partial RELRO   No canary found   NX enabled    No PIE          No

$ objdump -d -M intel ./fmt_audit_32 | grep -B 4 -A 3 "printf@plt"
 80491b2:  8d 45 b8             lea    eax,[ebp-0x48]
 80491b5:  50                   push   eax
 80491b6:  e8 d5 fe ff ff       call   8049090 <printf@plt>
 80491bb:  83 c4 10             add    esp,0x10
```

Look closely at `0x80491b2`–`0x80491b6`: only a single pointer (`[ebp-0x48]`, the input buffer) is pushed onto the stack before `call printf@plt`. There is no literal `"%s"` pushed first! In `cdecl`, `[esp+0]` is the format string pointer, `[esp+4]` is the 1st variadic slot, `[esp+8]` is the 2nd, and so on—which means saved locals right inside the caller's stack frame sit only a few words away.

---

## Non-Destructive Stack Probe & `_FORTIFY_SOURCE` Behavior

To confirm an uncontrolled format string during a defensive code review without corrupting memory, use read-only specifiers like `%p` or `%08x` on an unhardened lab binary, then compare it against a build compiled with `-D_FORTIFY_SOURCE=2`:

```bash
# Unhardened lab build: leaks 32-bit stack words from caller frame
./fmt_audit_32 "PROBE:%08x.%08x.%08x.%08x"
# Output: PROBE:00000040.f7f90580.080491a9.424f5250

# Fortified build (_FORTIFY_SOURCE=2/3) blocks %n from writable memory
./fmt_audit_fortified "%n"
# Output: *** %n in writable segment detected ***
# Aborted (core dumped)
```

Notice what `_FORTIFY_SOURCE` does at runtime: glibc replaces `printf` with `__printf_chk`, which refuses `%n` if the format string resides in a writable segment (stack, heap, or `.bss`/`.data`). Note that `_FORTIFY_SOURCE` still allows read specifiers like `%x` or `%s` if the source slipped past compiler checks—so **compile-time warnings** remain essential to eradicate the bug completely.

---

## Compiler Hardening & Static Analysis Flags

Every C/C++ CI pipeline should treat format-string bugs as hard build failures using `-Werror=format-security` alongside full modern binary protections:

```bash
gcc -m32 -O2 -Wall -Wextra -Wformat=2 -Werror=format-security \
    -D_FORTIFY_SOURCE=3 -fstack-protector-strong \
    -fPIE -pie -Wl,-z,relro,-z,now \
    -o fmt_audit_hardened fmt_audit.c
```

With `-Werror=format-security`, GCC refuses to compile `printf(user_input)` at all:

```text
fmt_audit.c:4:5: error: format not a string literal and no format arguments [-Werror=format-security]
    4 |     printf(user_input);
      |     ^~~~~~
cc1: all warnings being treated as errors
```

Pairing `-Werror=format-security` with Full RELRO (`-Wl,-z,relro,-z,now`) and PIE ensures that both format-string primitives and GOT-overwrite targets are eliminated from production binaries.

---

## Defensive Review Checklist

- **Always pass literal format strings:** Use `fputs(str, stdout)` or `printf("%s", str)` whenever printing arbitrary strings; apply the same rule to `syslog()`, `snprintf()`, and `errx()`.
- **Fail builds on format warnings:** Enable `-Wformat=2 -Werror=format-security` in `CFLAGS`/`CXXFLAGS` across all targets.
- **Ship full ELF mitigations:** Compile with `-O2 -D_FORTIFY_SOURCE=3 -fstack-protector-strong -fPIE -pie -Wl,-z,relro,-z,now` and verify with `checksec` in CI.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
