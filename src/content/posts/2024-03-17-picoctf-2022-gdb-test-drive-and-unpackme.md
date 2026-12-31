---
title: "picoCTF (2022) — GDB Test Drive & Unpackme"
description: "Hands-on ELF reversing notes: skipping sleep() via GDB jump in GDB Test Drive, and unpacking UPX-compressed binaries cleanly in Unpackme."
pubDate: "2024-05-08"
slug: "picoctf-2022-gdb-test-drive-and-unpackme"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 31
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "gdb", "upx-unpacking", "ghidra"]
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ Both **GDB Test Drive** and **Unpackme** from picoCTF 2022 are awesome beginner ELF reversing challenges because they teach two habits every analyst uses constantly: steering control flow dynamically inside GDB, and spotting packed binaries before wasting time staring at obfuscated stubs in Ghidra.

![Suisei RE](/assets/images/advice/linux.gif)

---

## Challenge Context & Initial Triage

Before opening a debugger or decompiler, always run quick static triage (`file`, `readelf`, and `strings`) to understand architecture, symbol stripping, and whether a binary is packed:

```bash
$ file gdbme unpackme-upx
gdbme:        ELF 64-bit LSB pie executable, x86-64, dynamically linked, not stripped
unpackme-upx: ELF 64-bit LSB executable, x86-64, statically linked, no section header

$ strings unpackme-upx | grep -i upx
$Info: This file is packed with the UPX executable packer http://upx.sf.net $
$Id: UPX 3.96 Copyright (C) 1996-2020 the UPX Team. All Rights Reserved. $
```

Right away, those two outputs tell completely different stories. `gdbme` still has symbols (`not stripped`), making function lookup effortless, while `unpackme-upx` reports `no section header` and contains the unmistakable `UPX!` signature.

---

## Part 1 — GDB Test Drive: Bypassing `sleep(100000)`

Running `./gdbme` directly appears to hang forever. Disassembling `main` inside GDB shows why: the binary loads `0x186a0` (`100000` seconds—over 27 hours) into `edi` and calls `sleep@plt` right before `rotate_encrypt`, which decodes and prints the flag.

Instead of patching bytes on disk, we can break right before `sleep@plt` and redirect `$rip` past the call using `jump`:

```gdb
$ gdb -q ./gdbme
(gdb) set disassembly-flavor intel
(gdb) disas main
...
   0x00000000000012aa <+94>:    mov    edi,0x186a0
   0x00000000000012af <+99>:    call   0x10a0 <sleep@plt>
   0x00000000000012b4 <+104>:   lea    rax,[rbp-0x40]
   0x00000000000012b8 <+108>:   mov    rdi,rax
   0x00000000000012bb <+111>:   call   0x11d9 <rotate_encrypt>
...
(gdb) break *(main+99)
Breakpoint 1 at 0x12af
(gdb) run
Breakpoint 1, 0x00005555555552af in main ()
(gdb) jump *(main+104)
Continuing at 0x5555555552b4.
picoCTF{...}
[Inferior 1 (process 4120) exited normally]
```

**Why `jump *(main+104)` works cleanly:** `main+104` does not read the return value of `sleep()` in `eax`—it immediately overwrites `rax` with `[rbp-0x40]`. As an alternative, you could also leave control flow intact and overwrite the argument register at the breakpoint (`set $edi = 0` followed by `continue`), which is often safer when skipping a function whose return value or stack adjustments matter.

---

## Part 2 — Unpackme: Decompressing UPX & Recovering `main`

If you drop `unpackme-upx` straight into Ghidra, you won't see `main` or flag logic—you'll only see UPX's runtime decompression stub allocating memory and unpacking the real ELF segments in RAM. Since it uses standard UPX without header tampering, `upx -d` restores the original binary cleanly:

```bash
$ upx -d unpackme-upx -o unpacked
                       Ultimate Packer for eXecutables
                          Copyright (C) 1996 - 2020
UPX 3.96        Markus Oberhumer, Laszlo Molnar & John Reiser   Jan 23rd 2020

        File size         Ratio      Format      Name
   --------------------   ------   -----------   -----------
   1002364 <-    379748   37.89%   linux/amd64   unpacked

Unpacked 1 file.

$ file unpacked
unpacked: ELF 64-bit LSB executable, x86-64, statically linked, stripped
```

Even though `unpacked` is statically linked and stripped, its `.text` and `.rodata` sections are now intact on disk. Opening `unpacked` in Ghidra (or tracing from the entry point's first argument to `__libc_start_main`) reveals `main`, where the program prompts for an integer and compares it against a hardcoded hex constant:

```c
// Reconstructed logic from Ghidra decompilation of `unpacked`
int main(void) {
    int guess = 0;
    printf("What's my favorite number? ");
    scanf("%d", &guess);

    if (guess == 0xb83cb) { // 0xb83cb == 754635 in decimal
        rotate_decrypt(encrypted_flag);
    } else {
        puts("Sorry, that's not it!");
    }
    return 0;
}
```

Converting `0xb83cb` to decimal (`754635`) and passing it to `./unpacked` prints the decrypted flag immediately. Notice also how `readelf -S unpacked` confirms the section table is fully restored (`.text`, `.rodata`, `.data`), whereas `unpackme-upx` only exposed `LOAD` program headers (`readelf -l`) before decompression.

---

## Reversing & Defensive Takeaways

- **Always inspect packing before decompiling:** Missing section headers, unusual section names (`UPX0`, `UPX1`), and high-entropy payloads signal a runtime packer.
- **Know multiple debugger bypasses:** `jump *addr` is great for skipping self-contained delays, while `set $edi = 0` or `return` preserves caller expectations when return values are checked.
- **Packing is not protection:** Off-the-shelf packers like UPX only compress binaries; they offer zero confidentiality against standard unpacking tools or memory dumps after `_start`.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
