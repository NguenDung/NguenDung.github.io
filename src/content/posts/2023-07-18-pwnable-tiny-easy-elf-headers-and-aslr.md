---
title: "pwnable.kr — tiny_easy: Minimal ELF Headers & Full ASLR Entropy"
description: "Inspecting hand-crafted ELF binaries and verifying kernel randomize_va_space — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-08-11"
slug: "pwnable-tiny-easy-elf-headers-and-aslr"
category: "Pwn"
series: "pwnable"
seriesOrder: 9
difficulty: "Advanced"
tags: ["pwnable", "pwn", "elf-internals", "mitigations"]
officialUrl: "https://pwnable.kr/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ Today we are cracking open **pwnable.kr — tiny_easy**, one of the smallest runnable binaries you will ever meet, to explore how the Linux kernel parses hand-crafted ELF headers and why 32-bit ASLR entropy behaves dramatically differently from 64-bit address space randomization. Let's inspect every byte!

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Anatomy of a Hand-Crafted Minimal ELF

Most compiled C binaries contain dozens of sections (`.interp`, `.plt`, `.got`, `.dynsym`, `.rodata`) and weigh several kilobytes. The Linux kernel's `binfmt_elf` loader, however, does **not** require section headers (`e_shoff`, `e_shnum`) to execute a statically linked binary—only a valid `Elf32_Ehdr` (52 bytes) and at least one `PT_LOAD` `Elf32_Phdr` (32 bytes).

Because several trailing fields of `Elf32_Ehdr` are ignored or tolerant, authors can even overlap the Program Header (`Phdr`) inside the ELF Header (`Ehdr`) starting at offset `0x04` or `0x1c`, packing executable machine code right into unused header bytes:

```bash
$ ls -la ./tiny_easy
-r-xr-xr-x 1 root root 90 Aug 11  2023 ./tiny_easy

$ readelf -h -l ./tiny_easy
ELF Header:
  Magic:   7f 45 4c 46 01 01 01 00 00 00 00 00 00 00 00 00
  Class:                             ELF32
  Type:                              EXEC (Executable file)
  Machine:                           Intel 80386
  Entry point address:               0x8048054
  Start of program headers:          52 (bytes into file)
  Number of program headers:         1
  Number of section headers:         0

Program Headers:
  Type           Offset   VirtAddr   PhysAddr   FileSiz MemSiz  Flg Align
  LOAD           0x000000 0x08048000 0x08048000 0x0005a 0x0005a RWE 0x1000
```

Notice two striking properties in `readelf`:
1. **Zero section headers (`Number of section headers: 0`)** — standard disassemblers that rely solely on `.text` section boundaries will show nothing until you inspect raw program segments (`objdump -D -b binary -m i386` or `ndisasm`).
2. **A single `LOAD` segment marked `RWE` (Readable, Writable, Executable)** with **no `PT_GNU_STACK` header**. On older 32-bit x86 kernels without hardware NX or when `PT_GNU_STACK` is omitted, the kernel defaults the process stack to `READ_IMPLIES_EXEC` (`RWE`), allowing code execution from stack and environment pages.

---

## The Four-Instruction Entry Point & `argv[0]` Trust

Disassembling from the entry point `0x08048054` (file offset `0x54`) reveals the entire `.text` payload of `tiny_easy`—just 6 bytes of machine code:

```nasm
08048054:  58        pop eax          ; argc
08048055:  5a        pop edx          ; argv[0] pointer
08048056:  8b 12     mov edx, [edx]   ; dereference first 4 bytes of argv[0] string
08048058:  ff d2     call edx         ; jump to address encoded in argv[0][0..3]
```

At `_start` under the Linux i386 System V ABI, the kernel places `argc` at `[esp]`, `argv[0]` at `[esp+4]`, followed by `argv[1..n]`, `NULL`, and the `envp[]` pointer array. By popping `argc` and `argv[0]`, dereferencing `argv[0]` as a 32-bit address, and executing `call edx`, the binary directly transfers control to whatever 4-byte address sits at the start of `argv[0]`.

Because `execve(path, argv, envp)` lets the caller set `argv[0]` independently of `path`, an invoker controls both the target address (`edx`) and massive environment data (`envp`) mapped onto the process stack.

---

## Verifying Kernel ASLR Entropy (`randomize_va_space`)

Why does this matter when analyzing ASLR? On Linux, `/proc/sys/kernel/randomize_va_space` governs randomization:
- `0`: ASLR completely disabled.
- `1`: Conservative randomization (stack, `mmap` base, and VDSO; heap `brk` fixed unless PIE).
- `2`: Full randomization (adds `brk` heap randomization alongside stack, `mmap`, and PIE executable base).

However, **address space width determines how effective `randomize_va_space = 2` actually is**. On 32-bit `i386` targets, the user-space virtual address space is limited (`0x00000000`–`0xbfffffff`), typically yielding only ~8–19 bits of stack/mmap entropy. You can measure the exact variance across runs in a clean shell check:

```bash
$ cat /proc/sys/kernel/randomize_va_space
2

# Compare stack address dispersion on 64-bit vs 32-bit personality (if supported)
$ for i in $(seq 1 4); do grep '\[stack\]' /proc/self/maps; done
7ffc9b814000-7ffc9b835000 rw-p 00000000 00:00 0                          [stack]
7ffdf3e1a000-7ffdf3e3b000 rw-p 00000000 00:00 0                          [stack]
7ffe41c92000-7ffe41cb3000 rw-p 00000000 00:00 0                          [stack]
7ffd8024e000-7ffd8026f000 rw-p 00000000 00:00 0                          [stack]
```

In a 32-bit binary with an executable stack (`READ_IMPLIES_EXEC`) and narrow ASLR entropy, placing megabytes of environment padding narrows the remaining guess space dramatically. By contrast, on modern 64-bit `x86_64` binaries (`28+` bits of entropy plus hardware `NX`), brute-forcing a stack address becomes computationally infeasible and executing stack bytes triggers an immediate `SIGSEGV`.

---

## Hardening ELF Binaries & Runtime Boundaries

To prevent minimal-ELF / legacy-ABI surprises in production Linux builds, verify both linker headers and kernel runtime policies:

```bash
# 1. Force non-executable stack (PT_GNU_STACK RW) and PIE at link time
gcc -O2 -fPIE -pie -Wl,-z,noexecstack -Wl,-z,relro,-z,now -o app app.c

# 2. Confirm PT_GNU_STACK lacks the 'E' (Executable) flag and binary is DYN (PIE)
readelf -h -l ./app | grep -E "Type:|GNU_STACK" -A1
  Type:                              DYN (Position-Independent Executable file)
  GNU_STACK      0x0000000000000000 0x0000000000000000 0x0000000000000000
                 0x0000000000000000 0x0000000000000000  RW     0x10

# 3. Verify kernel full ASLR and increase mmap entropy where supported
sysctl kernel.randomize_va_space vm.mmap_rnd_bits
```

### Key Engineering Takeaways
- **Never ship 32-bit `i386` binaries** when 64-bit `x86_64` is available; 32-bit virtual address space lacks sufficient ASLR entropy against large environment or heap sprays.
- **Explicitly emit `PT_GNU_STACK (RW)`** (`-Wl,-z,noexecstack`) so the kernel never falls back to `READ_IMPLIES_EXEC`.
- **Audit binaries by segments (`readelf -l`), not just sections (`readelf -S`)**—malware and stripped minimal ELFs routinely omit section headers entirely while still loading cleanly via `PT_LOAD`.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)
