---
title: "Crackmes RE — Reading ELF Program Headers, Sections & Entry Points"
description: "Using readelf and objdump to map .text, .rodata, .init_array, and dynamic symbols — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-06-19"
slug: "crackmes-elf-section-headers-and-entry-points"
category: "Reverse Engineering"
series: "crackmes"
seriesOrder: 1
difficulty: "Beginner"
tags: ["crackmes", "reverse-engineering", "elf-internals", "linux"]
officialUrl: "https://crackmes.one/"
featured: false
comments: true
readingTime: 4
---

Konbanwa, stargazers — **SuiiKawaii** here! 👋✨ Welcome to the first entry in our **Crackmes RE** series: **Reading ELF Program Headers, Sections & Entry Points**. Before opening a disassembler, knowing how Linux maps an ELF file into memory and which functions execute *before* `main()` saves hours of guessing on stripped binaries.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Two Views of Every ELF Binary

An Executable and Linkable Format (`ELF`) binary carries two structural tables with very different consumers:

| Table | ELF Header Fields | Consumer | Purpose |
|---|---|---|---|
| **Program Headers (`Phdr`)** | `e_phoff`, `e_phnum` | Linux kernel & `ld-linux.so` | **Execution view:** defines `PT_LOAD` memory segments (`R`, `W`, `X`), `PT_INTERP`, and `PT_DYNAMIC` |
| **Section Headers (`Shdr`)** | `e_shoff`, `e_shnum` | Linkers, `objdump`, `gdb`, Ghidra | **Linking view:** names granular regions such as `.text`, `.rodata`, `.init_array`, and `.symtab` |

Because the Linux kernel **ignores Section Headers at runtime**, Crackme authors routinely strip `.symtab` (`strip --strip-all`) or even zero out `e_shoff` completely. Understanding `Phdr` segments ensures you can still locate executable code and read-only strings even when section names are gone.

---

## Inspecting `e_entry` and `PT_LOAD` Segments with `readelf`

Start every static triage by reading the ELF header (`-h`) and program headers (`-l`) together:

```bash
$ readelf -h -l ./crackme01
ELF Header:
  Type:                              DYN (Position-Independent Executable file)
  Machine:                           Advanced Micro Devices X86-64
  Entry point address:               0x10a0

Program Headers:
  Type           Offset             VirtAddr           PhysAddr           Flags  Align
  INTERP         0x0000000000000318 0x0000000000000318 0x0000000000000318 R      0x1
      [Requesting program interpreter: /lib64/ld-linux-x86-64.so.2]
  LOAD           0x0000000000000000 0x0000000000000000 0x0000000000000000 R      0x1000
  LOAD           0x0000000000001000 0x0000000000001000 0x0000000000001000 R E    0x1000
  LOAD           0x0000000000002000 0x0000000000002000 0x0000000000002000 R      0x1000
  LOAD           0x0000000000002dd8 0x0000000000003dd8 0x0000000000003dd8 RW     0x1000

 Section to Segment mapping:
  Segment Sections...
   02     .interp .dynsym .dynstr .rodata
   03     .init .plt .plt.got .text .fini
   04     .rodata .eh_frame
   05     .init_array .fini_array .dynamic .got .data .bss
```

From just those lines, we already know:
- The binary is PIE (`Type: DYN`), so runtime addresses equal `PIE_base + offset`.
- Execution begins at `_start` (`0x10a0`), **not** `main()`.
- Segment `03` (`R E`, offset `0x1000`) holds `.plt` and `.text` code; Segment `04` (`R`, offset `0x2000`) holds `.rodata` constants and password prompts.

---

## Tracing `.init_array` Before `main()`

Why do beginners sometimes miss anti-debugging checks (`ptrace(PTRACE_TRACEME)`) or XOR-decoded flag tables when jumping straight to `main()`? Because `_start` passes `main`, `.init`, and **`.init_array`** pointers to `__libc_start_main`, which executes every constructor in `.init_array` *before* `main()` starts!

```c
// Crackme pattern: runs inside .init_array before main() is ever entered
#include <stdio.h>
#include <sys/ptrace.h>
#include <stdlib.h>

__attribute__((constructor))
static void pre_main_check(void) {
    if (ptrace(PTRACE_TRACEME, 0, NULL, NULL) == -1) {
        puts("Debugger detected before main()!");
        exit(1);
    }
}

int main(void) {
    puts("Welcome to Crackme 01!");
    return 0;
}
```

You can spot `.init_array` constructors immediately using `readelf -S` and `objdump`:

```bash
# Dump the raw 64-bit function pointers inside .init_array (little-endian)
$ readelf -x .init_array ./crackme01
Hex dump of section '.init_array':
  0x00003dd8 80110000 00000000 a9110000 00000000 ................
#              ^^^^^^^^                  ^^^^^^^^
#              0x1180 (frame_dummy)      0x11a9 (pre_main_check!)

# Disassemble the constructor at offset 0x11a9 directly
$ objdump -d -M intel --start-address=0x11a9 --stop-address=0x11e0 ./crackme01
00000000000011a9 <pre_main_check>:
    11a9: f3 0f 1e fa           endbr64
    11ad: 55                    push   rbp
    11ae: 48 89 e5              mov    rbp,rsp
    11b1: b9 00 00 00 00        mov    ecx,0x0
    ...
    11c7: e8 a4 fe ff ff        call   1070 <ptrace@plt>
```

---

## Finding `main()` on Stripped Binaries in `gdb`

Even after `strip --strip-all ./crackme01` deletes `.symtab` and function names like `main`, `_start` still has to pass `main`'s address in `RDI` (on x86-64) to `__libc_start_main`:

```bash
$ objdump -d -M intel --start-address=0x10a0 --stop-address=0x10ca ./crackme01
00000000000010a0 <_start>:
    ...
    10b4: 48 8d 3d 34 01 00 00  lea    rdi,[rip+0x134]   # 0x11ef -> main()!
    10bb: ff 15 1f 2f 00 00     call   QWORD PTR [rip+0x2f1f] # __libc_start_main@GOT
```

- **Check `.init_array` and `.fini_array` first** on any Crackme that exits mysteriously before reaching `main()`.
- **Inspect `.dynsym` (`readelf --dyn-syms`)** instead of `.symtab` on stripped dynamically linked binaries — imported library functions like `strcmp@PLT` and `ptrace@PLT` remain visible to the dynamic linker.
- **Analyze unfamiliar samples in an isolated sandbox/VM** before running them under `gdb` or `ltrace`.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
