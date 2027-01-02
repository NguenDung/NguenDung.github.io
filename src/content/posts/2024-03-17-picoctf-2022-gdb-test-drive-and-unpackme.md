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
readingTime: 6
---

Run `./gdbme` in a terminal and nothing happens—the cursor just sits there blinking for hours. Drop `unpackme-upx` into Ghidra and `main` seems to have vanished behind a wall of memory-mapping boilerplate. Both challenges from picoCTF 2022 strip away the comforting illusion that you can solve every ELF binary simply by clicking `main` in a decompiler. Before you touch a single breakpoint or rename a variable, you have to understand two core Linux binary realities: dynamic control-flow steering at runtime, and how packers hide real code inside compressed `PT_LOAD` segments.

![Suisei RE](/assets/images/picoctf/suisei-6.gif)

---

## First-Pass ELF Triage: Headers Tell the Story

Before attaching GDB or waiting for Ghidra's auto-analyzer to chew through dead code, run `file`, `readelf`, and `strings` to check architecture, linking model, symbol presence, and packer markers:

```bash
$ file gdbme unpackme-upx
gdbme:        ELF 64-bit LSB pie executable, x86-64, dynamically linked, not stripped
unpackme-upx: ELF 64-bit LSB executable, x86-64, statically linked, no section header

$ readelf -l unpackme-upx | grep -E "Type|LOAD"
  Type           Offset             VirtAddr           PhysAddr
  LOAD           0x0000000000000000 0x0000000000400000 0x0000000000400000
  LOAD           0x000000000005c000 0x000000000045c000 0x000000000045c000

$ strings unpackme-upx | grep -i upx
$Info: This file is packed with the UPX executable packer http://upx.sf.net $
$Id: UPX 3.96 Copyright (C) 1996-2020 the UPX Team. All Rights Reserved. $
```

That `no section header` note on `unpackme-upx` often confuses newcomers. The Linux kernel's ELF loader (`fs/binfmt_elf.c`) does not read section headers (`.text`, `.rodata`, `.data`) at all when executing a binary—it only maps `PT_LOAD` program headers into virtual memory. Section headers exist purely for linkers and static analysis tools. UPX omits them intentionally and collapses the executable into compressed blocks plus a small loader stub, which is why Ghidra shows almost nothing useful until the binary unpacks itself.

---

## Redirecting Execution in `gdbme` Without Patching Disk Bytes

Disassembling `main` in `gdbme` shows why the process hangs: following the System V AMD64 ABI, the program loads `0x186a0` (`100000` seconds, roughly 27.7 hours) into `edi`—the first integer argument register—and calls `sleep@plt` right before `rotate_encrypt` decodes and prints the flag.

You could patch the binary with `nop` bytes on disk, or hook `sleep` via `LD_PRELOAD`, but GDB lets you steer execution cleanly in memory without touching the file:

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

Notice the address shift between `disas main` (`0x12af`) and the runtime hit (`0x5555555552af`). Because `gdbme` is compiled as a Position Independent Executable (`pie`), the kernel randomizes its base address via ASLR (`0x555555554000` under GDB with ASLR disabled by default), while symbolic offsets like `*(main+99)` resolve dynamically against the relocated base.

### Why `jump` Works Here—And When It Breaks

Jumping straight from `main+99` to `main+104` is safe in this specific function for two reasons:

1. Breaking *before* `call` executes means the return address was never pushed onto `rsp`, so skipping the `call` keeps the stack frame balanced.
2. `main+104` immediately overwrites `rax` (`lea rax, [rbp-0x40]`) without inspecting `sleep()`'s return value.

In real malware or crackmes, blind `jump` calls fail in subtle ways. If the skipped function expects to initialize a buffer via a pointer, or if the caller checks `test eax, eax` after the call, jumping past it will crash or take the failure branch. A cleaner, ABI-respecting alternative is to overwrite the argument register right before the call (`set $edi = 0` followed by `continue`), or step into `sleep@plt` and issue `return 0` so the function's return register and stack cleanup remain consistent.

---

## Inside UPX Packing & Unpacking `unpackme-upx`

Instead of letting Ghidra struggle with compressed bytes, look at what UPX actually does at runtime versus what `upx -d` restores on disk:

```text
  Packed ELF (on disk)                  Runtime Memory (after stub)
+----------------------+              +------------------------------+
| PT_LOAD (UPX stub)   | -- _start -> | Decompresses blocks via mmap |
| Compressed payload   |              +--------------+---------------+
| [No section headers] |                             | jumps to OEP
+----------------------+                             v
                                      +------------------------------+
                                      | Original .text / .rodata     |
                                      | [Restored code & strings]    |
                                      +------------------------------+
```

Because `unpackme-upx` uses stock UPX without header tampering, `upx -d` reverses the compression cleanly and rebuilds the section header table:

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
$ readelf -S unpacked | head -n 12
```

Even though `unpacked` is statically linked and `stripped` (so function names like `main` are gone), `readelf -S` confirms `.text` and `.rodata` are back. In Ghidra, you can locate `main` in seconds on any stripped x86-64 glibc binary by clicking the entry point (`_start`): the first argument loaded into `rdi` right before `call __libc_start_main` is always the address of `main`.

Decompiling that function shows a straightforward integer check before decrypting the flag:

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

Converting `0xb83cb` to `754635` and passing it to `./unpacked` prints the flag.

### When `upx -d` Refuses to Cooperate

Real-world packed malware frequently breaks `upx -d` on purpose by overwriting the `UPX!` magic bytes (`0x21585055`) or zeroing out `p_filesize` in the UPX pack header. When that happens, you have two reliable fallbacks: patch the magic bytes back in a hex editor if the compression stream itself is intact, or run the binary under GDB inside an isolated VM, break on the stub's final jump to the Original Entry Point (OEP) or `mmap`/`mprotect`, and dump the unpacked segments directly from `/proc/<pid>/maps` using GDB's `dump memory`.

---

## Defensive & Detection Guidance

- **Treat packers as telemetry, not obfuscation:** Legitimate embedded builds occasionally use UPX to save flash space, while unexpected packed binaries on production servers warrant immediate scrutiny.
- **Hunt with YARA and runtime behavioral rules:** Static YARA signatures matching UPX stub sequences (`UPX!`, `UPX0`, `UPX1`) catch stock packers on disk, while eBPF/auditd alerts on `memfd_create` followed by `execveat` or anonymous `PROT_READ | PROT_WRITE | PROT_EXEC` allocations catch custom in-memory unpackers even after header tampering.
- **Verify provenance in CI:** Enforce signed artifacts (such as Sigstore `cosign` or distro package signatures) rather than relying on binary obfuscation to protect logic or hardcoded secrets—anything shipped to an endpoint can be unpacked in memory.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/automation/sui.gif)
