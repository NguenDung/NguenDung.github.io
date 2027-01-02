---
title: "pwnable.kr — flag: UPX Binary Packing & Static Unpacking Workflow"
description: "Detecting UPX headers with file/strings and unpacking cleanly for static review — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-06-08"
slug: "pwnable-flag-upx-packing-and-static-triage"
category: "Reverse Engineering"
series: "pwnable"
seriesOrder: 2
difficulty: "Beginner"
tags: ["pwnable", "reverse-engineering", "upx-unpacking", "elf-internals"]
officialUrl: "https://pwnable.kr/"
featured: false
comments: true
readingTime: 5
---

Konmachi!! **SuiiKawaii** here! 👋✨ Every reverse engineer eventually runs into that confusing moment: you drop a binary into Ghidra or run `strings`, and instead of `main()`, you see mangled symbols, strange section names, and compressed noise. That is the hallmark of a **packer**, and **pwnable.kr — `flag`** is the cleanest possible introduction to spotting **UPX**, unpacking it statically without executing untrusted code, and inspecting the recovered ELF.

![Suisei Intro](/assets/images/markdown/suii.gif)

---

## 1. Challenge Context & Packer Mechanics

The `flag` prompt gives a single hint: *"Papa brought me a packed present! let's see what's inside."* Running the binary directly simply prints `I will malloc() and strcpy the flag there. take it.`—no flag appears on stdout.

Executable packers like **UPX (Ultimate Packer for eXecutables)** compress an ELF or PE binary's original code and data sections on disk and prepend a small runtime **unpacker stub**. When executed:
1. The OS loader maps the packed `PT_LOAD` segments (typically a zero-filled `memsz` reservation for `UPX0` and the compressed payload + stub in `UPX1`).
2. The stub decompresses the original sections in memory, restores page permissions (`R-X`, `RW-`), and jumps to the **Original Entry Point (OEP)**.

Because static disassemblers only inspect the compressed bytes on disk, trying to reverse a packed binary directly wastes hours analyzing decompression boilerplate instead of the real program.

---

## 2. Static Triage: Fingerprinting UPX

Always inspect an unknown binary statically inside an isolated sandbox before running it or loading it into a heavy decompiler:

```bash
$ file ./flag
./flag: ELF 64-bit LSB executable, x86-64, version 1 (GNU/Linux), statically linked, no section header

$ readelf -l ./flag
Elf file type is EXEC (Executable file)
Entry point 0x4488c0
There are 3 program headers, starting at offset 64

Program Headers:
  Type           Offset   VirtAddr           PhysAddr           FileSiz  MemSiz   Flg Align
  LOAD           0x000000 0x0000000000400000 0x0000000000400000 0x0492e8 0x0492e8 R E 0x200000
  LOAD           0x0492e8 0x00000000006492e8 0x00000000006492e8 0x000000 0x000000 RW  0x200000
  GNU_STACK      0x000000 0x0000000000000000 0x0000000000000000 0x000000 0x000000 RWE 0x10

$ strings -n 4 ./flag | grep -i upx
UPX!
$Info: This file is packed with the UPX executable packer http://upx.sf.net $
$Id: UPX 3.08 Copyright (C) 1996-2011 the UPX Team. All Rights Reserved. $
```

Three dead giveaways jump out immediately:
- `no section header` combined with `statically linked` and only two `LOAD` segments (classic UPX ELF layout).
- Literal `UPX!` magic markers and the `$Info: This file is packed with the UPX executable packer` banner.
- Trying `objdump -d ./flag` fails or prints almost nothing useful because section headers are stripped.

---

## 3. Clean Static Unpacking & Disassembly

Because the binary uses standard, untampered UPX headers, we can decompress it **statically** (zero code execution!) using `upx -d`. Always work on a copy so your original artifact hash stays intact:

```bash
$ cp ./flag ./flag.unpacked
$ upx -d ./flag.unpacked
                       Ultimate Packer for eXecutables
                          Copyright (C) 1996 - 2020
UPX 3.96        Markus Oberhumer, Laszlo Molnar & John Reiser   Jan 23rd 2020

        File size         Ratio      Format      Name
   --------------------   ------   -----------   -----------
   883745 <-    335288   37.94%   linux/amd64    flag.unpacked

Unpacked 1 file.

$ file ./flag.unpacked
./flag.unpacked: ELF 64-bit LSB executable, x86-64, version 1 (GNU/Linux), statically linked, for GNU/Linux 2.6.24, not stripped
```

Even better: unpacking restored the full ELF section headers **and** the symbol table (`not stripped`)! Now `objdump` or `gdb` takes us straight to `main` without guessing offsets:

```bash
$ objdump -d -M intel ./flag.unpacked | grep -A 25 "<main>:"
0000000000401164 <main>:
  401164: 55                      push   rbp
  401165: 48 89 e5                mov    rbp,rsp
  401168: 48 83 ec 10             sub    rsp,0x10
  40116c: bf 84 f1 49 00          mov    edi,0x49f184
  401171: e8 fa 0f 00 00          call   402170 <puts>
  401176: bf 64 00 00 00          mov    edi,0x64
  40117b: e8 e0 78 00 00          call   408a60 <malloc>
  401180: 48 89 45 f8             mov    QWORD PTR [rbp-0x8],rax
  401184: 48 8b 15 f5 14 2c 00    mov    rdx,QWORD PTR [rip+0x2c14f5]  # 6c2680 <flag>
  40118b: 48 8b 45 f8             mov    rax,QWORD PTR [rbp-0x8]
  40118f: 48 89 d6                mov    rsi,rdx
  401192: 48 89 c7                mov    rdi,rax
  401195: e8 e6 f3 ff ff          call   400580 <strcpy>
```

At `0x401184`, `main` loads the pointer stored at symbol `<flag>` (`0x6c2680`) and copies it into the `malloc(100)` buffer—never printing it! Reading the string referenced at `<flag>` via `gdb` (or `readelf -x .rodata` after resolving the pointer stored in `.data`) yields the solution completely statically.

*(Note: When a harder crackme overwrites the `UPX!` bytes with zeros or random characters so `upx -d` refuses with `NotPackedException`, you can either restore the `UPX!` magic bytes in a hex editor or set a hardware breakpoint at the tail-jump `jmp` at the end of the stub inside an isolated debugger to dump the unpacked memory at OEP.)*

---

## 4. Defensive Triage & Detection Rule

In malware and supply-chain pipelines, packers are often flagged during artifact ingestion using narrow YARA rules targeting UPX headers alongside anomalous section counts:

```yara
rule ELF_UPX_Packed_Artifact {
    meta:
        description = "Flags UPX-packed ELF executables for automated unpacking prior to static scan"
    strings:
        $elf = { 7F 45 4C 46 }
        $upx_magic = "UPX!" ascii
        $upx_info  = "packed with the UPX executable packer" ascii
    condition:
        $elf at 0 and ($upx_magic or $upx_info)
}
```

---

## 5. Reverse Engineering Checklist

- **Fingerprint before decompiling:** Run `file`, `readelf -lS`, `strings`, and section entropy checks first to detect UPX or custom packers early.
- **Keep originals immutable:** Always copy samples before running `upx -d` so forensic hashes and packer metadata are preserved.
- **Unpack statically whenever possible:** Never run unknown packed binaries outside an ephemeral, network-isolated analysis VM.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
