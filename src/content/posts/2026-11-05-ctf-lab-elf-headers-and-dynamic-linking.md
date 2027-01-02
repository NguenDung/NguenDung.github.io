---
title: "CTF Field Lab — ELF Internals, Sections, PLT & GOT Explained"
description: "Binary analysis reference explaining ELF headers, segments vs sections, lazy dynamic linking through PLT/GOT, and checksec mitigations."
pubDate: "2026-03-07"
slug: "ctf-lab-elf-headers-and-dynamic-linking"
category: "Reverse Engineering"
series: "ctf-labs"
seriesOrder: 3
difficulty: "Intermediate"
tags: ["ctf-labs", "reverse-engineering", "elf-internals", "pwn", "mitigations", "ghidra", "gdb"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 5
---

Halloo **SuiiKawaii** dessu!! Almost every Linux reverse-engineering or binary-exploitation challenge starts with an **ELF (Executable and Linkable Format)** file. Knowing how the kernel maps segments, why `.symtab` disappears in stripped binaries while `.dynsym` survives, and how lazy binding hops through `.plt` and `.got.plt` makes Ghidra decompilations and GDB crashes click instantly.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Dual Views: Sections vs. Program Segments

An ELF file serves two different consumers at once:
1. **Linkers & debuggers (`Sections`):** Viewed via `readelf -S`. Sections break code and data into logical pieces—`.text` (machine instructions), `.rodata` (string literals and `const` tables), `.data` (initialized globals), and `.bss` (zero-initialized globals that occupy zero bytes on disk).
2. **The Linux kernel loader (`Segments / Program Headers`):** Viewed via `readelf -l`. When `execve()` launches a binary, the kernel ignores section names completely and maps `PT_LOAD` segments into virtual memory pages with strict `R`, `W`, and `X` flags, while `PT_INTERP` specifies the dynamic linker (`/lib64/ld-linux-x86-64.so.2`).

```bash
# Inspect ELF header (Type: DYN means PIE; EXEC means fixed base address)
readelf -h ./chall | grep -E "Class|Type|Machine|Entry"
#   Class:                             ELF64
#   Type:                              DYN (Position-Independent Executable file)
#   Machine:                           Advanced Micro Devices X86-64
#   Entry point address:               0x1080

# Inspect Program Headers (what the OS actually maps into memory)
readelf -l ./chall | grep -A 1 -E "INTERP|LOAD|GNU_STACK|GNU_RELRO"
#   INTERP         0x0000000000000318 0x0000000000000318 ...
#       [Requesting program interpreter: /lib64/ld-linux-x86-64.so.2]
#   LOAD           0x0000000000001000 0x0000000000001000 ... R E    0x1000
#   LOAD           0x0000000000002dd8 0x0000000000003dd8 ... RW     0x1000
#   GNU_STACK      0x0000000000000000 0x0000000000000000 ... RW     0x10
#   GNU_RELRO      0x0000000000002dd8 0x0000000000003dd8 ... R      0x1
```

Notice how `.text` and `.rodata` are grouped into separate read-only / read-execute `PT_LOAD` pages, whereas `.data`, `.got.plt`, and `.bss` sit in the `RW` segment. When `GNU_STACK` shows `RW` (not `RWE`), the hardware `NX` bit blocks shellcode execution on the stack.

---

## Lazy Dynamic Linking: PLT & GOT Mechanics

Because shared libraries like `libc.so.6` are loaded at ASLR-randomized addresses at runtime, the compiler cannot hardcode the address of `puts()` or `printf()` inside `.text`. Instead, dynamically linked binaries use two cooperating tables:

- **`.plt` (Procedure Linkage Table):** Small read-execute (`R-X`) trampoline stubs inside the binary. Calling `puts(...)` in `main` emits `call puts@plt`.
- **`.got.plt` (Global Offset Table for PLT):** A writable (`RW-`) table of 64-bit pointers storing the runtime address of each external function.

On the **first call** to `puts@plt` under lazy binding (`Partial RELRO`):
1. `puts@plt` executes an indirect jump through its `.got.plt` slot (`jmp *puts@got.plt`).
2. Before resolution, that `.got.plt` slot points right back to the next instruction inside `puts@plt` (`push 0` — the relocation index).
3. `puts@plt` jumps to `.plt[0]`, which invokes `_dl_runtime_resolve` in `ld-linux`.
4. `_dl_runtime_resolve` locates `puts` inside `libc.so.6`, writes the real `libc` address into `puts@got.plt`, and jumps to it.
5. Every subsequent call to `puts@plt` jumps straight to `libc` in one instruction.

```bash
# Inspect PLT trampoline stubs and dynamic relocations
objdump -d -M intel -j .plt ./chall | grep -A 4 "<puts@plt>"
# 0000000000001050 <puts@plt>:
#     1050: f3 0f 1e fa           endbr64
#     1054: f2 ff 25 7d 2f 00 00  bnd jmp QWORD PTR [rip+0x2f7d]  # 0x3fd8 <puts@GLIBC_2.2.5>
#     105b: 0f 1f 44 00 00        nop    DWORD PTR [rax+rax*1+0x0]

readelf -r ./chall | grep -E "puts|printf"
# 000000003fd8  000200000007 R_X86_64_JUMP_SLO 0000000000000000 puts@GLIBC_2.2.5 + 0
# 000000003fe0  000300000007 R_X86_64_JUMP_SLO 0000000000000000 printf@GLIBC_2.2.5 + 0
```

Even when a binary is compiled with `strip`, local symbol names in `.symtab` are removed, yet `.dynsym` and `R_X86_64_JUMP_SLO` relocations remain intact so `ld-linux` can still resolve `libc` imports—giving reverse engineers immediate anchors around user input (`fgets`, `read`) and output (`puts`). You can confirm what survived stripping by comparing `readelf -s` against `nm -D ./chall` (or `objdump -T ./chall`); stripped binaries print `no symbols` for `nm`, while `nm -D` continues listing every imported and exported dynamic symbol cleanly.

---

## Compiler Mitigations & Why Full RELRO Matters

Because lazy binding requires `.got.plt` to remain writable (`RW`) after startup, any arbitrary-write bug in a `Partial RELRO` binary can overwrite `puts@got.plt` with another function pointer and hijack control flow on the next `puts()` call. Enabling **Full RELRO** (`-Wl,-z,relro,-z,now`) forces `ld-linux` to resolve every imported symbol at process startup and immediately `mprotect()` the entire GOT region read-only (`R--`).

```bash
# Compare a legacy/unhardened binary against a hardened production build
checksec --file=./chall_legacy
# RELRO:    Partial RELRO   | Stack: No canary  | NX: NX enabled | PIE: No PIE (0x400000)

checksec --file=./chall_hardened
# RELRO:    Full RELRO      | Stack: Canary     | NX: NX enabled | PIE: PIE enabled
```

---

## Hardening Checklist for C/C++ Toolchains

- **Compile with full modern mitigations:** Build release binaries with position-independent executables, stack canaries, non-executable stacks, and immediate binding:

```bash
gcc -O2 -fPIE -pie -fstack-protector-strong -D_FORTIFY_SOURCE=2 \
  -Wl,-z,relro,-z,now -Wl,-z,noexecstack \
  -o chall_hardened main.c
```

- **Verify mitigations in CI:** Run `checksec --file=./chall_hardened` (or `readelf -d` checking `BIND_NOW` and `FLAGS_1`) in your build pipeline so accidental Makefile edits never ship a `Partial RELRO` or `No PIE` binary to production.
- **Avoid static linking unless required:** Fully static binaries disable ASLR for `libc` gadgets unless explicitly compiled with `-static-pie`, and they prevent picking up OS-level `libc` security patches without rebuilding every artifact.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/crypto/sui.gif)
