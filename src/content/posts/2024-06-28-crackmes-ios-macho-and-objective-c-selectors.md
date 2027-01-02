---
title: "Crackmes RE — Mach-O Binaries, Objective-C Selectors & Swift Metadata"
description: "Mapping objc_msgSend targets and Swift demangled symbols cleanly — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-08-25"
slug: "crackmes-ios-macho-and-objective-c-selectors"
category: "Reverse Engineering"
series: "crackmes"
seriesOrder: 8
difficulty: "Advanced"
tags: ["crackmes", "reverse-engineering", "mobile-security", "ghidra"]
officialUrl: "https://crackmes.one/"
featured: false
comments: true
readingTime: 5
---

Konmachi — **SuiiKawaii** here! 👋✨ Stripped ELF binaries hide almost everything once local symbols vanish, yet Apple Mach-O crackmes built with Objective-C or Swift behave very differently. Because the Apple runtime relies on dynamic message dispatch and reflection metadata, a huge amount of structural intent survives compilation if you know which sections to read.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## 1. Mach-O Headers, Load Commands & Runtime Sections

Before touching a disassembler, inspect the container format. macOS and iOS targets frequently ship as **Universal (Fat) binaries** starting with magic `0xcafebabe`, wrapping architecture-specific Mach-O slices (`0xfeedfacf` for 64-bit little-endian ARM64 or x86_64). Unlike ELF program headers, Mach-O uses `LC_SEGMENT_64` load commands to map `__TEXT`, `__DATA_CONST`, and `__DATA`, alongside `LC_DYLD_CHAINED_FIXUPS` (or `LC_DYLD_INFO_ONLY` on older targets) for pointer rebasing and symbol binding.

```bash
# Inspect universal slices, load commands, and Objective-C / Swift sections
$ file ./LicenseBox.app/Contents/MacOS/LicenseBox
./LicenseBox.app/Contents/MacOS/LicenseBox: Mach-O universal binary with 2 architectures: [x86_64] [arm64]

$ lipo -archs ./LicenseBox.app/Contents/MacOS/LicenseBox
x86_64 arm64

$ otool -l ./LicenseBox.app/Contents/MacOS/LicenseBox | grep -E "cmd LC_|segname|sectname" -A 1
  sectname __objc_classlist
   segname __DATA_CONST
  sectname __objc_selrefs
   segname __DATA
  sectname __swift5_types
   segname __TEXT
```

Notice how `__DATA_CONST.__objc_classlist` holds pointers to class metadata (`class_ro_t` and `class_rw_t`), `__DATA.__objc_selrefs` stores deduplicated selector pointers patched by `dyld` at launch, and `__TEXT.__swift5_types` indexes Swift nominal type descriptors.

---

## 2. Resolving `objc_msgSend` Targets on ARM64

Objective-C method calls compile down to `objc_msgSend(id self, SEL op, ...)`, which turns static call graphs into a sea of indirect calls to the same stub. On ARM64, the receiver arrives in `x0` and the selector pointer in `x1`, followed by method arguments in `x2` onward. Newer Apple SDKs also emit `objc_msgSend$selectorName` compiler stubs where the selector name is encoded directly in the stub symbol, saving an instruction per call site.

When Ghidra or IDA shows an unresolved `objc_msgSend`, follow the `adrp` + `ldr` pair populating `x1` back into `__objc_selrefs`. Each entry points to a null-terminated C string inside `__TEXT.__objc_methname`.

```asm
; ARM64 Objective-C dispatch inside -[LicenseController verifyInput:]
0x1000048a0:  adrp  x8, #0x10000c000          ; page of __DATA.__objc_selrefs
0x1000048a4:  ldr   x1, [x8, #0x118]          ; x1 = SEL ("validateToken:forUser:")
0x1000048a8:  mov   x2, x20                   ; arg1 = user token NSString*
0x1000048ac:  mov   x3, x21                   ; arg2 = username NSString*
0x1000048b0:  mov   x0, x19                   ; self = LicenseVerifier instance
0x1000048b4:  bl    _objc_msgSend
0x1000048b8:  cbz   w0, 0x100004910           ; branch on BOOL return
```

You can also dump the complete class, superclass, method IMP addresses, and ivar offsets directly from the binary without running it:

```bash
# Dump Objective-C class hierarchy and method IMP addresses statically
$ otool -oV -arch arm64 ./LicenseBox.app/Contents/MacOS/LicenseBox | head -n 14
Contents of (__DATA_CONST,__objc_classlist) section
0000000100008140 0x1000083c8 _OBJC_CLASS_$_LicenseVerifier
    isa        0x1000083a0 _OBJC_METACLASS_$_LicenseVerifier
    superclass 0x0 _OBJC_CLASS_$_NSObject
    data       0x100008410 (struct class_ro_t *)
        name         0x100006b20 LicenseVerifier
        baseMethods  0x100008458 (struct method_list_t *)
            imp   0x100004a20 -[LicenseVerifier validateToken:forUser:]
```

If a crackme uses stripped helper blocks or custom selectors, patching `x1` cross-references inside Ghidra's `ObjectiveC2` analyzer immediately restores direct `IMP` navigation.

---

## 3. Demangling Swift Symbols & Parsing `__swift5_*` Metadata

Pure Swift methods avoid `objc_msgSend` unless marked `@objc` or `dynamic`, using vtable dispatch, witness tables, or direct static calls instead. Even when local debug symbols are stripped, exported symbols, protocol conformances, and reflection strings persist in `__TEXT.__swift5_types`, `__TEXT.__swift5_fieldmd`, and `__TEXT.__swift5_reflstr`.

On ARM64 Swift ABI, keep two register conventions in mind: `x20` carries `self` (the context/instance pointer) across calls, and `x21` acts as the `swifterror` register for throwing functions. Meanwhile, mangled Swift names encode module name, nominal type, argument types, and return types in a compact grammar:

```bash
# Extract Swift symbols and demangle signatures cleanly
$ nm -gU -arch arm64 ./LicenseBox.app/Contents/MacOS/LicenseBox \
  | grep -E '^\w+ T _\$s' \
  | xcrun swift-demangle
00000001000051c0 T LicenseBox.KeyValidator.verify(token: Swift.String) throws -> Swift.Bool
00000001000054e8 T LicenseBox.KeyValidator.deriveMask(seed: Swift.UInt64) -> [Swift.UInt8]
```

If the crackme strips the symbol table completely (`strip -x`), you can still recover type and field names from `__swift5_reflstr` and `__swift5_types` using a quick Ghidra Python helper to annotate undocumented addresses:

```python
# Ghidra Jython snippet: list Swift reflection strings from __swift5_reflstr
mem = currentProgram.getMemory()
blk = mem.getBlock("__swift5_reflstr")
if blk:
    addr = blk.getStart()
    end = blk.getEnd()
    while addr.compareTo(end) < 0:
        raw = []
        cur = addr
        while cur.compareTo(end) <= 0:
            b = mem.getByte(cur) & 0xff
            cur = cur.add(1)
            if b == 0:
                break
            raw.append(chr(b))
        if raw:
            print("{} -> {}".format(addr, "".join(raw)))
        addr = cur
```

---

## 4. Defensive Engineering: Hardening Apple Binaries

Studying Mach-O crackmes highlights how easily mobile and desktop apps leak business logic through runtime metadata. When shipping production macOS or iOS software, keep these engineering controls in place:

- **Eliminate client-side trust:** Never treat a local `verify(token:)` boolean or entitlement check as authoritative; validate licenses and sensitive state transitions on a backend server.
- **Minimize unintended Objective-C exposure:** Avoid `@objcMembers` or unnecessary `dynamic` modifiers on security-sensitive Swift classes so the compiler can devirtualize and inline internal helpers.
- **Strip local symbols & verify visibility:** Compile release targets with `STRIP_INSTALLED_PRODUCT = YES`, `-fvisibility=hidden`, and `SWIFT_REFLECTION_METADATA_LEVEL = none` (when reflection is unused) to shrink `__swift5_reflstr` exposure.
- **Verify Mach-O posture in CI:** Run automated checks (`otool -hv`, `codesign -dv --entitlements -`) on release artifacts to confirm hardened runtime, library validation, and stripped debug tables before distribution.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/protections/sui.gif)
