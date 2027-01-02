---
title: "Crackmes RE — Windows PE Format: Import Tables, RVAs & Rich Headers"
description: "Inspecting PE32/PE64 sections, IAT entries, and timestamps with pefile — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-07-04"
slug: "crackmes-pe-format-imports-exports-and-rva"
category: "Reverse Engineering"
series: "crackmes"
seriesOrder: 3
difficulty: "Beginner"
tags: ["crackmes", "reverse-engineering", "ghidra", "forensics"]
officialUrl: "https://crackmes.one/"
featured: false
comments: true
readingTime: 5
---

Yahallo, crewmates! **SuiiKawaii** back on deck! 💙☄️ Whenever you drop a Windows crackme or unfamiliar `.exe` into Ghidra, the disassembler relies entirely on the Portable Executable (PE) headers to map bytes into sections, resolve API names, and find the entry point. Understanding how RVAs, Import Tables, and Rich Headers actually line up on disk versus in memory makes triage dramatically faster—and immediately exposes packed or tampered binaries.

![Suisei Intro](/assets/images/maze/suipad.gif)

---

## 1. Disk Layout vs. Virtual Memory Mapping

A PE file does not look the same on disk as it does once the Windows loader maps it into virtual memory:

- **On disk**, headers and sections are aligned to `FileAlignment` (commonly `0x200` / 512 bytes) to save space. Each section starts at `PointerToRawData` and occupies `SizeOfRawData` bytes.
- **In memory**, sections are aligned to `SectionAlignment` (typically `0x1000` / 4096 bytes, one memory page) relative to `ImageBase` (e.g., `0x140000000` for PE64 or `0x400000` for PE32).

Because those two alignments differ, offsets inside the file cannot be used directly as memory addresses. Instead, PE structures store **Relative Virtual Addresses (RVAs)**—offsets measured from `ImageBase` once the binary is mapped into RAM.

---

## 2. Converting RVAs to Raw File Offsets

Suppose an import descriptor or string pointer references `RVA = 0x1A240`. To read those bytes directly from the `.exe` on disk, you locate the section whose virtual range `[VirtualAddress, VirtualAddress + VirtualSize)` contains the RVA, subtract the section's `VirtualAddress`, and add its `PointerToRawData`:

$$\text{FileOffset} = (\text{RVA} - \text{VirtualAddress}) + \text{PointerToRawData}$$

Let's inspect a sample crackme using Python's `pefile` library to verify section mappings, entropy, and manual RVA translation side by side:

```python
import pefile

pe = pefile.PE("sample_crackme.exe", fast_load=False)

print(f"Machine: {hex(pe.FILE_HEADER.Machine)} | ImageBase: {hex(pe.OPTIONAL_HEADER.ImageBase)}")
print(f"EntryPoint RVA: {hex(pe.OPTIONAL_HEADER.AddressOfEntryPoint)}\n")

for sec in pe.sections:
    name = sec.Name.rstrip(b"\x00").decode(errors="replace")
    print(
        f"{name:<8} VA={hex(sec.VirtualAddress):<8} VSize={hex(sec.Misc_VirtualSize):<8} "
        f"RawPtr={hex(sec.PointerToRawData):<8} RawSize={hex(sec.SizeOfRawData):<8} "
        f"Entropy={sec.get_entropy():.2f}"
    )

target_rva = pe.OPTIONAL_HEADER.AddressOfEntryPoint
for sec in pe.sections:
    if sec.VirtualAddress <= target_rva < sec.VirtualAddress + max(sec.Misc_VirtualSize, sec.SizeOfRawData):
        manual_off = (target_rva - sec.VirtualAddress) + sec.PointerToRawData
        print(f"\nEntryPoint file offset: manual={hex(manual_off)}, pefile={hex(pe.get_offset_from_rva(target_rva))}")
```

Running that against an unpacked MSVC crackme vs. a packed binary immediately reveals structural anomalies:

```text
Machine: 0x8664 | ImageBase: 0x140000000
EntryPoint RVA: 0x14c0

.text    VA=0x1000   VSize=0x6820   RawPtr=0x400    RawSize=0x6a00   Entropy=6.34
.rdata   VA=0x8000   VSize=0x2c10   RawPtr=0x6e00   RawSize=0x2e00   Entropy=4.91
.data    VA=0xb000   VSize=0x0640   RawPtr=0x9c00   RawSize=0x0400   Entropy=2.18
.rsrc    VA=0xc000   VSize=0x1100   RawPtr=0xa000   RawSize=0x1200   Entropy=5.12

EntryPoint file offset: manual=0x8c0, pefile=0x8c0
```

Watch out for two classic red flags in section tables:
1. **`RawSize == 0` with large `VirtualSize` and `EXECUTE | WRITE` flags**: Typical of unpacked memory stubs or UPX (`UPX0`/`UPX1`) decompression buffers.
2. **Section entropy above `7.2`**: Strongly suggests compressed or encrypted payloads rather than normal x86-64 code (which usually sits around `6.0–6.6`).

---

## 3. Walking the Import Address Table (IAT) & Delay-Load APIs

The `IMAGE_DIRECTORY_ENTRY_IMPORT` directory points to an array of `IMAGE_IMPORT_DESCRIPTOR` structs, one per imported DLL. Each descriptor links two parallel tables:
- **Import Lookup Table (`OriginalFirstThunk`)**: Preserved array of function names or ordinals on disk.
- **Import Address Table (`FirstThunk`)**: Identical to the ILT on disk, but overwritten at load time by the Windows loader with resolved virtual addresses of the actual DLL functions.

```python
if hasattr(pe, "DIRECTORY_ENTRY_IMPORT"):
    for entry in pe.DIRECTORY_ENTRY_IMPORT:
        dll = entry.dll.decode(errors="replace")
        apis = [
            imp.name.decode(errors="replace") if imp.name else f"Ordinal#{imp.ordinal}"
            for imp in entry.imports
        ]
        print(f"[{dll}] ({len(apis)} imports): {', '.join(apis[:8])}")
```

In crackmes, a tiny import table containing only `LoadLibraryA`, `GetProcAddress`, and `VirtualProtect` usually means the author resolves real APIs dynamically at runtime to keep static analysis blind. Conversely, seeing `CryptAcquireContextW` or `BCryptHashData` in `bcrypt.dll` tells you the challenge uses Windows CNG rather than hand-rolled math. Don't forget to also check `DIRECTORY_ENTRY_DELAY_IMPORT` and `DIRECTORY_ENTRY_EXPORT`—DLL crackmes often hide validation logic behind exported functions instead of `WinMain`.

---

## 4. Decoding the Undocumented Rich Header

Between the DOS stub (`This program cannot be run in DOS mode`) and the `PE\0\0` signature, Microsoft linkers embed the **Rich Header**—an XOR-encrypted array of `@comp.id` records ending with the marker `"Rich"` followed by a 4-byte XOR key. Each record encodes the exact compiler/assembler build number and the count of linked object files.

`pefile` automatically decrypts and validates this structure:

```python
if pe.RICH_HEADER:
    print(f"Rich Header Key: {hex(pe.RICH_HEADER.key)}")
    for idx in range(0, len(pe.RICH_HEADER.values), 2):
        comp_id = pe.RICH_HEADER.values[idx]
        count = pe.RICH_HEADER.values[idx + 1]
        prod_id = comp_id >> 16
        build_ver = comp_id & 0xFFFF
        print(f"  ProdID=0x{prod_id:04x} Build={build_ver:<6} ObjectCount={count}")
```

Why does this matter? First, it fingerprints the toolchain (MSVC vs. MinGW/Clang, which normally lack a Rich header). Second, in forensics and tampering audits, a mismatch between `TimeDateStamp` in the COFF header and modern MSVC Rich `Build` IDs—or a broken Rich checksum—indicates header spoofing or post-build binary patching.

---

## 5. Codifying Structural Triage into YARA

Once you identify a suspicious PE pattern—such as an executable section with inflated virtual size and minimal imports—capture it in a narrow, low-false-positive YARA rule using the `pe` module rather than fragile raw byte signatures:

```yara
import "pe"

rule Suspicious_Minimal_IAT_Executable_Section {
    meta:
        author = "SuiiKawaii"
        purpose = "Lab triage for packed or dynamically resolved PE crackmes"
    condition:
        uint16(0) == 0x5A4D and
        pe.is_pe and
        pe.number_of_imports <= 2 and
        pe.imports("kernel32.dll", "VirtualProtect") and
        for any sec in pe.sections : (
            (sec.characteristics & pe.SECTION_MEM_EXECUTE) != 0 and
            (sec.characteristics & pe.SECTION_MEM_WRITE) != 0 and
            sec.raw_data_size == 0 and
            sec.virtual_size > 0x1000
        )
}
```

Checking `pe.is_pe`, section permissions (`W+X`), and `raw_data_size == 0` targets structural loader invariants instead of volatile strings, giving you repeatable triage across whole sample sets.

---

## Thanks for reading!

May your RVAs always land inside valid sections — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/binary/sui.gif)
