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
readingTime: 6
---

Zero out the section header table offset (`e_shoff`) in a compiled Linux binary and `readelf -S` goes completely blind—yet `execve()` still launches the program without a warning. The Linux kernel never parses ELF sections at runtime; it maps **Program Headers (Segments)** into virtual memory and hands control to the dynamic linker. Once that split clicks, stripped binaries, ASLR base addresses, and PLT/GOT control-flow hijacks stop looking like black magic.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Linking View vs. Kernel Execution View

An **ELF (Executable and Linkable Format)** file serves two separate audiences through two overlapping header tables:

```text
ELF64 File on Disk                 Virtual Memory at execve()
┌─────────────────────────┐        ┌──────────────────────────────────┐
│ ELF Header (e_type/entry│        │ PT_LOAD (R--) : Headers, .rodata │
├─────────────────────────┤        ├──────────────────────────────────┤
│ Program Headers (e_phoff│───────▶│ PT_LOAD (R-X) : .plt, .text      │
├─────────────────────────┤        ├──────────────────────────────────┤
│ .interp / .dynsym / .plt│        │ PT_LOAD (RW-) : .data, .got.plt  │
│ .text / .rodata         │        │                 .bss (zero-fill) │
│ .data.rel.ro / .got.plt │        ├──────────────────────────────────┤
│ .data  (.bss = 0 bytes) │        │ PT_GNU_RELRO  : mprotect -> R--  │
├─────────────────────────┤        │ PT_GNU_STACK  : RW (NX enforced) │
│ Section Headers (e_shoff│ (unused└──────────────────────────────────┘
└─────────────────────────┘  by OS)
```

1. **Sections (Linker & Debugger View, `readelf -S`):** Break code and data into logical regions—`.text` (instructions), `.rodata` (`const` strings and jump tables), `.data` (initialized globals), and `.bss` (zero-initialized globals that occupy zero file bytes on disk, shown by `p_memsz > p_filesz` in the writable segment).
2. **Segments / Program Headers (Kernel Loader View, `readelf -l`):** Group page-aligned regions into `PT_LOAD` mappings with strict `R`, `W`, and `X` page permissions. `PT_INTERP` names the dynamic linker (`/lib64/ld-linux-x86-64.so.2`), which the kernel maps alongside the binary before jumping to the linker's entry point.

```bash
# Inspect ELF header (Type: DYN means PIE; EXEC means fixed load address)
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

When `GNU_STACK` shows `RW` (instead of `RWE`), the hardware `NX` bit marks stack pages non-executable so injected shellcode traps with `SIGSEGV` instead of running. Notice also `Type: DYN`: compiled with `-fPIE -pie`, the binary has no fixed `0x400000` load address, allowing ASLR to randomize its base page on every execution.

---

## Tracing Lazy Binding Across PLT and GOT

Because shared libraries like `libc.so.6` load at ASLR-randomized addresses at runtime, `.text` cannot hardcode the address of `puts()` or `printf()`. Dynamically linked binaries bridge that gap with two tables:

- **`.plt` (Procedure Linkage Table):** Read-execute (`R-X`) trampoline stubs inside the binary. Calling `puts(...)` in `main` compiles to `call puts@plt`.
- **`.got` and `.got.plt` (Global Offset Tables):** Writable (`RW-`) pointer tables. `.got` holds resolved pointers for global variables and data symbols (protected read-only after startup under Partial RELRO), while `.got.plt` stores resolved runtime addresses for external functions.

Under default lazy binding (`Partial RELRO`), the first call pays a one-time resolution cost while subsequent calls execute a single indirect jump:

```text
1st call to puts():
  main ─▶ puts@plt ─▶ jmp [puts@got.plt] ─┐
             ▲                            │ (initially points back into PLT stub)
             └────────────────────────────┘
             └─▶ push reloc_index ─▶ .plt[0] ─▶ _dl_runtime_resolve(link_map, reloc_idx)
                                                       │
                                      writes libc addr ┴─▶ jumps to libc!puts

2nd+ call to puts():
  main ─▶ puts@plt ─▶ jmp [puts@got.plt] ───────────────▶ libc!puts (direct)
```

Inside `.plt[0]`, the stub pushes the binary's `link_map` descriptor pointer (stored at `GOT[1]`) and jumps into `_dl_runtime_resolve` (stored at `GOT[2]`). The resolver uses `reloc_idx` to index `.rela.plt`, reads the symbol index out of `.dynsym`, looks up the ASCII function name in `.dynstr`, walks the loaded shared libraries in scope, patches `puts@got.plt` with the resolved virtual address, and transfers execution to `libc!puts`. On recent x86-64 Linux toolchains compiled with Intel CET (`-fcf-protection`), you will also spot `.plt.sec` alongside `.plt`: `call puts@plt` enters an `endbr64` landing pad in `.plt.sec` and executes `bnd jmp QWORD PTR [rip+...]`, keeping the lazy-resolver push stub isolated in `.plt` so Indirect Branch Tracking stays enforced cleanly.

```bash
# Inspect PLT trampoline stubs and dynamic relocations
objdump -d -M intel -j .plt -j .plt.sec ./chall | grep -A 4 "<puts@plt>"
# 0000000000001050 <puts@plt>:
#     1050: f3 0f 1e fa           endbr64
#     1054: f2 ff 25 7d 2f 00 00  bnd jmp QWORD PTR [rip+0x2f7d]  # 0x3fd8 <puts@GLIBC_2.2.5>
#     105b: 0f 1f 44 00 00        nop    DWORD PTR [rax+rax*1+0x0]

readelf -r ./chall | grep -E "puts|printf"
# 000000003fd8  000200000007 R_X86_64_JUMP_SLO 0000000000000000 puts@GLIBC_2.2.5 + 0
# 000000003fe0  000300000007 R_X86_64_JUMP_SLO 0000000000000000 printf@GLIBC_2.2.5 + 0
```

---

## What Survives strip: .symtab, .dynsym, and .dynamic

Running `strip --strip-all` removes `.symtab` and `.strtab`, erasing internal developer symbols (`verify_token`, `helper_hash`) and making decompiled function bodies default to `FUN_...` names in Ghidra. However, the binary **cannot** strip `.dynsym`, `.dynstr`, `.dynamic`, or `.rela.plt` (`R_X86_64_JUMP_SLOT`), because `ld-linux` needs those tables to locate `DT_NEEDED` libraries and resolve external calls at runtime.

Compare `nm ./chall` (which prints `no symbols` on a stripped target) against `nm -D ./chall` or `readelf --dyn-syms ./chall`, which continue listing every `fgets`, `read`, `strcmp`, and `puts` import cleanly. Do not overlook `.init_array` and `.fini_array` either—constructors registered with `__attribute__((constructor))` execute from `.init_array` *before* `main()` starts, making them a common hiding spot for anti-debug `ptrace` checks or environment setup.

One critical safety habit during static triage: inspect shared-library dependencies and loader search paths with `readelf -d ./chall | grep -E "NEEDED|RPATH|RUNPATH"` rather than running `ldd` on an untrusted binary. On some setups `ldd` invokes the target's `PT_INTERP` loader directly, executing untrusted code; checking `DT_RPATH` / `DT_RUNPATH` with `readelf -d` also exposes writable `$ORIGIN` library-search paths that could otherwise allow shared-object hijacking.

---

## RELRO, Canaries, and Compiler Mitigations

Lazy binding requires `.got.plt` to remain writable (`RW-`) after program startup. Notice how the linker arranges sections inside `PT_GNU_RELRO`: `.init_array`, `.fini_array`, `.dynamic`, `.data.rel.ro`, and `.got` (which holds `R_X86_64_GLOB_DAT` data pointers) sit together on pages aligned *before* `.got.plt`. In a **Partial RELRO** binary, `ld-linux` resolves `.got` at startup and marks those preceding pages read-only, while leaving `.got.plt` writable—meaning any arbitrary-write or format-string primitive can overwrite `puts@got.plt` with `system` or a one-gadget and hijack execution on the next `puts()` call.

Enabling **Full RELRO** (`-Wl,-z,relro,-z,now`) sets `DT_BIND_NOW` in `.dynamic`. Before jumping to `main`, `ld-linux` resolves every `R_X86_64_JUMP_SLOT` entry upfront and extends `mprotect(..., PROT_READ)` over the entire GOT region—eliminating `.got.plt` writes cleanly at the cost of a tiny startup delay on binaries with thousands of shared symbols.

```bash
# Compare a legacy/unhardened binary against a hardened production build
checksec --file=./chall_legacy
# RELRO:    Partial RELRO   | Stack: No canary  | NX: NX enabled | PIE: No PIE (0x400000)

checksec --file=./chall_hardened
# RELRO:    Full RELRO      | Stack: Canary     | NX: NX enabled | PIE: PIE enabled
```

---

## Hardening Checklist for C/C++ Toolchains

- **Compile with full modern mitigations:** Enable PIE, strong stack canaries, non-executable stacks, immediate binding, and glibc compile-time/runtime buffer checks (`-D_FORTIFY_SOURCE=2`, which swaps unsafe `memcpy`/`strcpy` calls for length-checked `__memcpy_chk` wrappers whenever object size is known):

```bash
gcc -O2 -fPIE -pie -fstack-protector-strong -D_FORTIFY_SOURCE=2 \
  -Wl,-z,relro,-z,now -Wl,-z,noexecstack \
  -o chall_hardened main.c
```

- **Gate releases in CI:** Run `checksec --file=./chall_hardened` or inspect `readelf -d` for `BIND_NOW` and `FLAGS_1` (`NOW`) in automated build checks so a rogue Makefile flag never ships a `Partial RELRO` or `No PIE` binary to production, and flag accidental `RPATH`/`RUNPATH` entries pointing at relative or writable directories.
- **Prefer dynamic linking over plain `-static`:** Fully static binaries lock out OS-level `libc` security patches without full rebuilds and disable `libc` ASLR unless explicitly compiled as `-static-pie` (note that static binaries also eliminate `.plt`/`.got.plt`, embedding libc routines directly into `.text`).

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/crypto/sui.gif)
