---
title: "Crackmes RE — .NET Binary Triage: IL Metadata, Resources & P/Invoke"
description: "Inspecting embedded resources and native interop calls in .NET assemblies — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-08-10"
slug: "crackmes-dotnet-dnspy-and-reflection-review"
category: "Reverse Engineering"
series: "crackmes"
seriesOrder: 6
difficulty: "Intermediate"
tags: ["crackmes", "reverse-engineering", "ghidra", "forensics"]
officialUrl: "https://crackmes.one/"
featured: false
comments: true
readingTime: 4
---

Yahallo, star-catchers! **SuiiKawaii** here! 💙☄️ Unlike native x86-64 ELF or PE binaries that strip symbols down to raw register math, .NET assemblies compile to **Common Intermediate Language (CIL)** accompanied by rich metadata tables. Even without source code, class names, method signatures, embedded resources, and native interop bridges remain structured inside the PE file—making .NET crackmes and triage audits a completely different ballgame.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## 1. Why CIL Metadata Changes Your Triage Workflow

Every managed `.exe` or `.dll` wraps a standard Windows PE container around a **CLR Header** (`IMAGE_DIRECTORY_ENTRY_COM_DESCRIPTOR`). Inside that directory live two key components:
- **Metadata Streams**: `#~` (or `#-`) holds relational tables (`TypeDef`, `MethodDef`, `MemberRef`, `ImplMap`, `ManifestResource`), `#Strings` holds identifiers, and `#US` stores UTF-16 user string literals referenced by `ldstr` opcodes.
- **IL Bytecode**: Stack-based instructions that manipulate strongly typed objects rather than raw pointers—unless the assembly crosses into unmanaged code via **P/Invoke** or `unsafe` blocks.

Because of this structure, tools like `ilspycmd`, `dnSpyEx`, or `AvaloniaILSpy` reconstruct near-original C# without heuristic guessing.

---

## 2. Safe Static Triage from the Command Line

Never double-click or dynamically load an untrusted `.NET` assembly in a reflection script with `Assembly.LoadFrom()` on your host: invoking types can trigger static constructors (`.cctor`) or module initializers (`<Module>.cctor`). Stick to pure static parsers first:

```bash
# 1. Confirm CLR header presence and UTF-16LE user strings
file ./CrackMeNet.exe
strings -el -n 6 ./CrackMeNet.exe | head -n 20

# 2. Decompile cleanly to a temporary directory via ILSpy CLI
ilspycmd -p -o ./decompiled ./CrackMeNet.exe

# 3. Inspect P/Invoke declarations and embedded resources with monodis (if installed)
monodis --pinvoke ./CrackMeNet.exe
monodis --mresources ./CrackMeNet.exe
```

If an assembly was obfuscated with ConfuserEx or Dotfuscator, method bodies may look scrambled, yet the `ImplMap` (P/Invoke) and `ManifestResource` metadata tables still immediately reveal external dependencies and hidden payloads.

---

## 3. Tracing Embedded Resources, Reflection & P/Invoke Bridges

Intermediate .NET crackmes rarely leave a plain `if (input == "flag")` sitting in `Main()`. Instead, they commonly hide the real verifier inside an encrypted `ManifestResource`, invoke methods dynamically via `System.Reflection`, or drop down to native Win32/C++ DLLs through `[DllImport]`. Here is a typical pattern you will encounter in decompiled C#:

```csharp
using System;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;

internal static class Gatekeeper
{
    // Native P/Invoke bridge into unmanaged helper DLL
    [DllImport("native_core.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int VerifyNativeToken(byte[] buf, int len);

    public static bool Check(string candidate)
    {
        var asm = Assembly.GetExecutingAssembly();
        using Stream? s = asm.GetManifestResourceStream("CrackMeNet.Assets.vault.bin");
        if (s is null) return false;

        byte[] payload = new byte[s.Length];
        _ = s.Read(payload, 0, payload.Length);
        for (int i = 0; i < payload.Length; i++) payload[i] ^= 0x5A;

        // Dynamic reflection dispatch hides static call graph
        Type? target = asm.GetType("CrackMeNet.Hidden.Scorer");
        MethodInfo? fn = target?.GetMethod("Validate", BindingFlags.NonPublic | BindingFlags.Static);
        if (fn is null) return false;

        byte[] raw = System.Text.Encoding.UTF8.GetBytes(candidate);
        return (bool)fn.Invoke(null, new object[] { raw, payload })!
            && VerifyNativeToken(raw, raw.Length) == 1;
    }
}
```

Notice the two pivots here:
1. **`GetManifestResourceStream`**: Tells you a static blob (`vault.bin`) is bundled right inside the `.NET` resource section and can be extracted directly without running the binary.
2. **`[DllImport("native_core.dll")]`**: Signals a **mixed-mode or split-binary boundary**. At that point, you switch from ILSpy/dnSpy to Ghidra or x64dbg to inspect `VerifyNativeToken` inside `native_core.dll`.

---

## 4. Extracting Metadata & Resources Without Loading the CLR

Using Python's `dnfile` library (pure static PE/CLR parsing—zero code execution), you can dump `ImplMap` P/Invoke targets, embedded `ManifestResource` blobs, and `#US` strings programmatically across dozens of samples:

```python
#!/usr/bin/env python3
"""Static .NET metadata, P/Invoke, and ManifestResource inspector using dnfile."""
import dnfile
from pathlib import Path

pe = dnfile.dnPE("CrackMeNet.exe")
md = pe.net.mdtables

print("=== P/Invoke (ImplMap) ===")
if md.ImplMap:
    for row in md.ImplMap:
        mod = row.ImportScope.row.Name if row.ImportScope and row.ImportScope.row else "?"
        print(f"  {mod} -> {row.ImportName}")

print("\n=== Embedded Resources ===")
for res in pe.net.resources:
    out_name = f"dumped_{res.name.replace('/', '_')}"
    Path(out_name).write_bytes(res.data)
    print(f"  Saved {res.name} ({len(res.data)} bytes) -> {out_name}")
```

Sample output from a multi-stage assembly:

```text
=== P/Invoke (ImplMap) ===
  native_core.dll -> VerifyNativeToken
  kernel32.dll -> IsDebuggerPresent

=== Embedded Resources ===
  Saved CrackMeNet.Assets.vault.bin (4096 bytes) -> dumped_CrackMeNet.Assets.vault.bin
```

If the assembly contains a **single-file .NET bundle** or **ReadyToRun (R2R) / NativeAOT** build, check `pe.net` first: NativeAOT compiles IL straight to machine code, stripping traditional `#~` tables and requiring native PE analysis instead.

---

## 5. Verification & Defensive Takeaways

Before trusting or shipping a .NET binary—or concluding a forensic review—verify Authenticode signatures and strong-name integrity, and keep client-side design limits front and center:

```bash
# Verify PE Authenticode signature integrity on Linux/macOS labs
osslsigncode verify -in CrackMeNet.exe
```

- **Obfuscation is not encryption**: String encryption and control-flow flattening in IL only delay inspection; once decrypted in memory or statically emulated, CIL yields readable high-level logic.
- **Keep secrets off the client**: Embedded resources, hardcoded symmetric keys, and P/Invoke license checks are fully inspectable by any user who owns the binary.
- **Audit mixed-mode boundaries carefully**: Managed memory safety stops at `[DllImport]`—native buffers passed via `byte[]` or `IntPtr` still require strict length checks inside the unmanaged DLL.

---

## Thanks for reading!

Keep your metadata clean and your `.cctor` unexecuted — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
