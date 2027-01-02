---
title: "Root-Me — Cracking: .NET Assembly Inspection & Metadata Review"
description: "Analyzing managed IL bytecode and verifying license/integrity checks cleanly — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-04-26"
slug: "rootme-cracking-pe-dotnet-and-ilspy-analysis"
category: "Reverse Engineering"
series: "rootme"
seriesOrder: 12
difficulty: "Beginner"
tags: ["rootme", "reverse-engineering", "ghidra", "ctf"]
officialUrl: "https://www.root-me.org/"
featured: false
comments: true
readingTime: 4
---

Konbanwa, Hoshiyomis — **SuiiKawaii** here! ☄️✨ In this Root-Me Cracking note, we are examining **.NET Assembly Inspection & Metadata Review**. Managed PE binaries built with C# or VB.NET look like ordinary Windows executables on disk, yet inside they carry rich Common Intermediate Language (`MSIL`) bytecode and symbol tables that make static reverse engineering dramatically cleaner than raw x86 disassembly.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Inside Managed PE Binaries: CLR Headers & MSIL

When you open a native C/C++ PE binary in Ghidra, you recover stripped assembly instructions and guessed variable names. By contrast, a .NET assembly embeds a **CLR Runtime Header** (`IMAGE_DIRECTORY_ENTRY_COM_DESCRIPTOR`) pointing to:

- **Metadata tables (`#~`):** Full class names, method signatures, parameter names, and field types—unless stripped by an obfuscator.
- **String heaps (`#Strings` and `#US`):** UTF-8 identifiers and UTF-16LE user string literals referenced directly by `ldstr` instructions.
- **MSIL bytecode:** Stack-based virtual machine instructions executed by the .NET Common Language Runtime (JIT-compiled at runtime).

---

## Triaging a .NET Executable Without Running It

In an isolated analysis VM or Linux container with `ilspycmd` (from `icsharpcode.ilspycmd`) or Mono's `monodis`, you can inspect the entire assembly statically without ever executing untrusted code:

```text
$ file ./CrackMeDotNet.exe
./CrackMeDotNet.exe: PE32 executable (console) Intel 80386 Mono/.Net assembly, for MS Windows

$ strings -el -n 6 ./CrackMeDotNet.exe | head -n 10
Enter activation key:
Access granted!
Invalid key.

$ monodis --assembly ./CrackMeDotNet.exe
Assembly Table
Name:          CrackMeDotNet
Hash Algoritm: 0x00008004
Version:       1.0.0.0
Flags:         0x00000000
```

Notice `strings -el`: .NET `#US` user strings are encoded in 16-bit little-endian (`UTF-16LE`), so plain ASCII `strings` misses user prompts and hardcoded comparison tokens unless `-el` is specified. Checking the Assembly Table via `monodis --assembly` or `ilspycmd` also confirms target runtime version, assembly flags, and whether a Strong Name public key token is embedded before you dive into individual methods.

---

## Reading MSIL & Reconstructed C# Control Flow

Opening the binary in ILSpy (or running `ilspycmd ./CrackMeDotNet.exe` to decompile to C#) reconstructs high-level control flow directly from the MSIL stack machine. Here is what a typical Root-Me license-check method looks like at the IL level:

```il
.method private hidebysig static bool ValidateToken(string candidate) cil managed
{
  .maxstack 3
  IL_0000: ldarg.0
  IL_0001: callvirt   instance int32 [System.Runtime]System.String::get_Length()
  IL_0006: ldc.i4.s   12
  IL_0008: beq.s      IL_000c
  IL_000a: ldc.i4.0
  IL_000b: ret
  IL_000c: ldarg.0
  IL_000d: ldstr      "SUISEI-2023!"
  IL_0012: call       bool [System.Runtime]System.String::op_Equality(string, string)
  IL_0017: ret
}
```

Decompiled back into C#, the validation logic and any transform (such as a character-wise XOR or SHA-256 comparison) become immediately readable:

```csharp
private static bool ValidateTransformedKey(string candidate)
{
    if (candidate == null || candidate.Length != 10)
    {
        return false;
    }

    byte[] expected = { 0x36, 0x20, 0x3c, 0x26, 0x30, 0x3c, 0x58, 0x52, 0x57, 0x56 };
    for (int i = 0; i < expected.Length; i++)
    {
        if (((byte)candidate[i] ^ 0x65) != expected[i])
        {
            return false;
        }
    }
    return true;
}
```

Once the invariant `((byte)candidate[i] ^ 0x65) == expected[i]` is identified from static review, verifying the reversible mapping offline takes two lines in Python without patching or running the executable:

```python
expected = [0x36, 0x20, 0x3c, 0x26, 0x30, 0x3c, 0x58, 0x52, 0x57, 0x56]
print("".join(chr(b ^ 0x65) for b in expected))
```

In real-world malware triage and legitimate software audits alike, keeping verification purely static prevents anti-debugging checks (`Debugger.IsAttached`) or malicious module initializers (`.cctor` static constructors) from triggering on your analyst workstation. Always review the `<Module>` type constructor and `Main` entrypoint first so you know whether any reflection, `Assembly.Load`, or native P/Invoke (`DllImport`) calls run before validation logic.

---

## Assembly Signing & Defensive Takeaways

From a blue-team and software-engineering standpoint, .NET Cracking challenges underscore a fundamental architectural rule: **never store secrets or authoritative license/entitlement decisions in client-side assemblies.**

```bash
# Inspect Authenticode / Strong Name metadata in defensive build verification
osslsigncode verify -in ./SignedClient.exe 2>/dev/null || sn -v ./ClientLib.dll
```

Key engineering takeaways for production .NET applications:

- **Move trust decisions server-side:** Validate licenses, feature entitlements, and cryptographic tokens on an authenticated backend rather than inside distributed client binaries.
- **Avoid hardcoded secrets in `#US`:** Never embed API keys, symmetric signing secrets, or internal endpoints inside client assemblies; decompilers recover them in seconds.
- **Use Authenticode signing for integrity:** Strong-name keys prevent accidental tampering, while Authenticode code signing with timestamping lets Windows and endpoint controls verify publisher authenticity.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
