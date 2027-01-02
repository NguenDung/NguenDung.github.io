---
title: "picoCTF 2024 — Packer"
description: "Reverse engineering walkthrough for picoCTF 2024 Packer: detecting a UPX-packed ELF executable, unpacking with upx -d, and decoding the hidden flag."
pubDate: "2025-09-11"
slug: "picoctf-2024-packer"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 2
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "upx-unpacking", "elf-internals", "encoding", "ghidra", "gdb"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 5
---

# picoCTF 2024 — Packer

Opening an unfamiliar ELF binary in Ghidra or running `strings` on it usually surfaces `main`, libc imports, or at least a few error messages. When `readelf -S` reports zero sections and the strings list collapses into a wall of high-entropy gibberish with `UPX!` tucked near the header, you are not looking at the real program yet—you are looking at its self-extracting wrapper. That is the exact setup of **picoCTF 2024 — Packer**.

![Suisei RE](/assets/images/picoctf/suisei-4.gif)

## The Binary on Disk

> *"Reverse this linux executable?"*

The challenge ships a single Linux executable named `out`. Running it prompts for input and checks a password, yet standard static triage produces almost no readable logic until the outer compression layer is stripped away.

---

## How UPX Wraps an ELF Executable

**UPX (Ultimate Packer for eXecutables)** compresses the loadable segments of a compiled binary—typically `.text`, `.rodata`, and `.data`—and prepends a small position-independent decompression stub. Instead of preserving standard ELF section headers (which the Linux kernel loader ignores at runtime anyway), UPX rewrites the `PT_LOAD` program headers so the OS maps two primary regions:

1. **`UPX0` (virtual-only reservation):** A `PT_LOAD` segment with `FileSiz = 0` and a large `MemSiz`, reserving virtual address space where the unpacked code will land.
2. **`UPX1` (compressed payload + stub):** Holds the compressed original segments, UPX's internal `l_info` / `p_info` metadata structs, and the runtime unpacker stub at the binary's advertised entry point (`e_entry`).

```text
On-Disk Packed ELF (`out`)                    In-Memory After UPX Stub Runs
+-------------------------------+             +-------------------------------+
| ELF Header (e_entry -> stub)  |             | Unpacked .text / .rodata      |
| PT_LOAD #1 (FileSiz=0, RWX)   | -- stub --> |   decompressed into UPX0      |
| PT_LOAD #2 (Compressed blob   | decompress  | Unpacked .data                |
|             + UPX stub + UPX!)|             |   stub jumps to Original EP   |
+-------------------------------+             +-------------------------------+
```

Because static disassemblers only see the compressed blob on disk, decompilers cannot recover the original `main()` function or string table until the binary is unpacked.

---

## Unpacking and Static Analysis

Start by confirming the ELF architecture, inspecting program headers, and checking for UPX markers:

```bash
file out
# out: ELF 64-bit LSB executable, x86-64, statically linked, no section header

readelf -l out | head -n 20
strings out | grep -i upx
# $Info: This file is packed with the UPX executable packer http://upx.sf.net $
# UPX!
```

A statically linked binary with `no section header` and the `UPX!` signature is an immediate green light to try standard decompression. Even if `upx` is not installed yet on a Debian or Ubuntu lab VM, `sudo apt install upx-ucl` adds it cleanly. Always preserve an untouched copy before unpacking in place, because `upx -d` rewrites its target file directly:

```bash
cp out out_unpacked
upx -d out_unpacked
#         File size         Ratio      Format      Name
#    --------------------   ------   -----------   -----------
#     877724 <-    336584   38.35%   linux/amd64   out_unpacked
# Unpacked 1 file.
```

Decompression restores the binary from ~336 KB back to ~877 KB along with its original ELF structure. Notice how the ELF metadata changes right away: running `readelf -S out_unpacked` now lists familiar sections such as `.init`, `.text`, `.rodata`, `.data`, and `.bss`, and `readelf -h out_unpacked` points `Entry point address` back to `_start` instead of the UPX stub. Next, search `.rodata` for strings around the password prompt:

```bash
strings out_unpacked | grep -i -C 3 "flag"
```

Among the restored strings sits a long hexadecimal literal beginning with `7069636f4354467b...` (`70 69 63 6f` in ASCII spells `pico`). Loading `out_unpacked` in Ghidra or running `objdump -d -M intel out_unpacked | grep -A 30 "<main>:"` confirms why that literal is there: the binary reads user input, converts each byte into two lowercase hex characters, and compares the resulting string with `strcmp` against that hardcoded constant. Because the comparison target sits directly in `.rodata`, you do not even need to run the executable—decode the extracted hex string straight in Python:

```bash
python3 -c 'print(bytes.fromhex("7069636f4354467b...").decode())'
```

That prints the plaintext `picoCTF{...}` flag cleanly in one line.

---

## Tampered UPX Headers, Dynamic Dumping & Detection

Standard `upx -d` works whenever UPX's internal `l_info` and `p_info` header checksums remain intact, but malware samples and harder CTF binaries routinely break static unpacking on purpose:

- **Patched `UPX!` magic or `l_info` fields:** Some packers overwrite the four `UPX!` signature bytes with `XXXX` or zero out `p_filesize` so `upx -d` aborts with `CantUnpackException` or `NotPackedException`. When only the signature bytes are altered, restoring `UPX!` at the expected offsets in a hex editor (`xxd` / `hexedit`) often lets `upx -d` unpack normally.
- **Dumping from memory when static unpacking fails:** Even a heavily mangled stub still has to reconstruct the original executable segments in memory before handing control to the program. In `gdb`, you can set a catchpoint or breakpoint on `mmap` / `mprotect` (or single-step out of the stub's final `jmp` into the `UPX0` virtual range) and write the unpacked pages to disk with `dump memory unpacked.bin <start> <end>`.
- **Packing is not secret storage:** Compressing an executable shrinks disk footprint and defeats naive `strings` triage, yet it provides zero confidentiality. Any hardcoded key, token, or flag inside `.rodata` reappears intact the moment the stub finishes decompressing—or the moment an analyst unpacks it statically.
- **Blue-team triage tip:** On Linux endpoints, legitimate statically linked utilities rarely ship without section headers. High Shannon entropy across `PT_LOAD` segments (`> 7.2` bits/byte), missing section headers, and anonymous `RWX` memory transitions (`mmap`/`mprotect` with `PROT_EXEC`) are strong YARA and eBPF/EDR signals worth alerting on.

---

## Signing Off

Spotting a packer early saves hours of staring at compressed stub bytes—check the headers, unpack a copy, and inspect the restored binary cleanly.

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/automation/sui.gif)
