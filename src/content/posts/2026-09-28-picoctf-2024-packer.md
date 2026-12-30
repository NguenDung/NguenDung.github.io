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
readingTime: 3
---

# picoCTF 2024 — Packer

Halloo **SuiiKawaii** dessu!! Time for some Reverse Engineering! In **picoCTF 2024 — Packer**, we're handed an ELF binary that looks mysteriously bare in `strings` and Ghidra — until we spot a classic executable packer!

![Suisei RE](/assets/images/picoctf/suisei-3.gif)

## Task

> *"Reverse this linux executable?"*

You are provided with a single compiled Linux binary named **`out`**. Running it asks for a password/flag, and normal static inspection doesn't immediately show readable flag logic.

---

## A little bit of Theory

An **executable packer** (most famously **UPX — Ultimate Packer for eXecutables**) compresses the original binary's `.text` and `.data` sections and wraps them inside a tiny stub loader.

At runtime:
1. The OS executes the **UPX stub**.
2. The stub decompresses the original code into memory.
3. Execution jumps to the original entry point (OEP).

Why does this matter in Reverse Engineering & Malware Analysis?
- Running `strings` or opening a packed binary in Ghidra shows **compressed gibberish** and only tiny stub sections (`UPX0`, `UPX1`) instead of real functions.
- Fortunately, standard UPX binaries preserve their signature (`UPX!`) and can be unpacked cleanly with a single command (`upx -d`).

---

## Solution

### 1. Recon the binary (`file`, `readelf`, `strings`)

Start with standard static triage:

```bash
file out
# out: ELF 64-bit LSB executable, x86-64, statically linked, no section header

strings out | grep -i upx
# $Info: This file is packed with the UPX executable packer http://upx.sf.net $
# UPX!
```

Spotting `no section header` + `UPX!` is a textbook giveaway that the binary is UPX-packed.

### 2. Unpack cleanly with UPX

Make a backup copy first (always a good habit!) and decompress with `upx -d`:

```bash
cp out out_unpacked
upx -d out_unpacked
#         File size         Ratio      Format      Name
#    --------------------   ------   -----------   -----------
#     877724 <-    336584   38.35%   linux/amd64   out_unpacked
# Unpacked 1 file.
```

Look at the size jump from ~336 KB back to ~877 KB!

### 3. Extract the flag logic (`strings` / `objdump` / Ghidra)

Now that the real binary is restored, check for flag references:

```bash
strings out_unpacked | grep -i -C 3 "flag"
```

You'll spot a prompt string along with a suspicious **hex-encoded ASCII string** starting with `7069636f4354467b...` (`70 69 63 6f` = `pico` in ASCII!).

If you also inspect `main()` in **Ghidra** or `objdump -d -M intel out_unpacked`, you'll see the binary compares your input (converted to hex) against that exact hardcoded hex string.

### 4. Decode the hex string with Python

Convert the extracted hex string back to UTF-8 text:

```bash
python3 -c 'print(bytes.fromhex("7069636f4354467b...").decode())'
```

And out pops the clean `picoCTF{...}` flag!

---

## Troubleshooting & Defense

- **`upx: command not found`?** Install it on Debian/Ubuntu/WSL via `sudo apt install upx-ucl`.
- **Modified UPX magic bytes in harder CTFs?** Some challenges overwrite `UPX!` with `XXXX` to break `upx -d`. Open the file in a hex editor (`hexedit` / `xxd`), restore `UPX!`, and try unpacking again — or dump memory in **GDB** right after the stub finishes decompressing.
- **Note on security:** Packing is **not encryption** and never protects secrets shipped inside client binaries.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
