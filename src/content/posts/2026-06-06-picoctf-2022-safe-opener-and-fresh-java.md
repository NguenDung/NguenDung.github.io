---
title: "picoCTF 2022 — Safe Opener & Fresh Java"
description: "Java bytecode & source reversing walkthrough for Safe Opener (Base64 key) and Fresh Java (decompiling KeygenMe.class with CFR/Jadx/Ghidra)."
pubDate: "2026-09-02"
slug: "picoctf-2022-safe-opener-and-fresh-java"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 24
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "encoding", "ghidra"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 6
---

# picoCTF 2022 — Safe Opener & Fresh Java

Running `file` on `KeygenMe.class` immediately tells you two things before opening a decompiler: it starts with the classic `0xCAFEBABE` JVM magic bytes, and its classfile format is `version 55.0 (Java 11)` (major version minus 44). Unlike stripped native C binaries that erase function names and types during linking, JVM `.class` files retain method descriptors, field signatures, and a full constant pool by design so the runtime verifier can type-check bytecode on load. Pairing **Safe Opener** and **Fresh Java** from picoCTF 2022 lets us walk cleanly from `.java` source triage down into raw JVM stack instructions.

![Book](/assets/images/picoctf/suisei-5.gif)

---

## Base64 Encoding Confusion in SafeOpener.java

**Safe Opener** provides readable `SafeOpener.java` source where `openSafe()` reads a line from `BufferedReader`, passes it through `Base64.getEncoder()`, and forwards the string to `activate()`:

```java
Base64.Encoder encoder = Base64.getEncoder();
String encodedkey = encoder.encodeToString(key.getBytes());
// ...
String password = "cGwzYXMzX2wzdF9tM18xbnQwX3RoM19zYWYz";
if (encodedkey.equals(password)) {
    System.out.println("Sesame open");
    return true;
}
```

Base64 maps every 3 input bytes (24 bits) into four 6-bit indices across the 64-character `A–Z a–z 0–9 + /` alphabet, expanding payload size by roughly 33% and appending `=` padding when the input byte count is not divisible by 3 (note `cGwzYXMzX2wzdF9tM18xbnQwX3RoM19zYWYz` is 36 characters with no trailing `=`, meaning the underlying secret length is a multiple of 3: 27 bytes). There is no secret key and no one-way compression—reversing it takes a single shell command:

```bash
$ printf '%s' 'cGwzYXMzX2wzdF9tM18xbnQwX3RoM19zYWYz' | base64 -d; echo
pl3as3_l3t_m3_1nt0_th3_saf3
```

Wrap that output in `picoCTF{pl3as3_l3t_m3_1nt0_th3_saf3}` and test it locally by compiling `javac SafeOpener.java` and piping the passphrase into `java SafeOpener` to confirm `"Sesame open"`. Notice two subtle Java I/O details in `SafeOpener.java`: `BufferedReader.readLine()` strips trailing `\n` or `\r\n` automatically, whereas `key.getBytes()` without an explicit `Charset` argument falls back to the JVM's default platform encoding (which differed between Windows `Cp1252` and Linux `UTF-8` prior to Java 18's JEP 400). On pure ASCII passphrases it matches everywhere, but in real applications omitting `StandardCharsets.UTF_8` causes cross-OS authentication bugs.

---

## Reading the JVM Operand Stack in KeygenMe.class

**Fresh Java** drops only `KeygenMe.class` with no source file. Before reaching for a GUI decompiler like `jadx-gui`, CFR, or Ghidra, inspect the binary directly with the JDK's built-in `javap` disassembler:

```bash
$ xxd -l 16 KeygenMe.class
00000000: cafe babe 0000 0037 0041 0a00 0f00 1f08  .......7.A......
$ javap -c -p KeygenMe.class | head -n 45
Compiled from "KeygenMe.java"
public class KeygenMe {
  public static void main(java.lang.String[]);
    Code:
       0: new           #7                  // class java/util/Scanner
      ...
      34: invokevirtual #25                 // Method java/lang/String.length:()I
      37: bipush        34
      39: if_icmpeq     51
      42: getstatic     #13                 // Field java/lang/System.out:Ljava/io/PrintStream;
      45: ldc           #29                 // String Invalid key
      47: invokevirtual #31                 // Method java/io/PrintStream.println:(Ljava/lang/String;)V
      50: return
      51: aload_2
      52: bipush        33
      54: invokevirtual #37                 // Method java/lang/String.charAt:(I)C
      57: bipush        125
      59: if_icmpeq     71
```

Because the JVM is a **stack-based virtual machine** rather than a register machine like x86-64, every instruction either pushes values onto the operand stack or consumes them from the top:

```text
Offset  Instruction               Operand Stack (bottom -> top)
------  -----------               -----------------------------
  51    aload_2                   [input_ref]
  52    bipush 33                 [input_ref, 33]
  54    invokevirtual charAt(I)C  [input.charAt(33)]
  57    bipush 125                [input.charAt(33), 125 ('}')]
  59    if_icmpeq 71              []  --> branch to next check if equal
```

Reading offsets `34–59` reveals the entire check structure:
- Offsets `34–39` verify `input.length() == 34`, printing `"Invalid key"` (`ldc #29`, which fetches a `CONSTANT_String` entry from the classfile constant pool) if not equal.
- Offsets `51–59` test `input.charAt(33) == 125` (`'}'`), and the remaining blocks walk **backward** from index `33` down to `0`.
- Passing `-v` (`javap -v KeygenMe.class`) dumps the entire constant pool (`#7`, `#13`, `#25`, `#29`, `#37`) plus the `SourceFile` attribute (`KeygenMe.java`), which remains present unless compiled with `javac -g:none`.

Opening `KeygenMe.class` in CFR (`java -jar cfr.jar KeygenMe.class`) or `jadx-gui` reconstructs the nested `if` chain directly as readable Java:

```java
if (string.length() != 34) {
    System.out.println("Invalid key");
    return;
}
if (string.charAt(33) != '}') {
    System.out.println("Invalid key");
    return;
}
```

---

## Automated Extraction & Opcode Edge Cases

Parsing `javap -c` in Python recovers all 34 characters cleanly, provided you account for how the JVM encodes small integer constants:

```python
import re
import subprocess

disasm = subprocess.check_output(["javap", "-c", "KeygenMe.class"], text=True)
pattern = re.compile(
    r"(?:bipush\s+(\d+)|iconst_(\d))\s+"
    r"\d+:\s+invokevirtual\s+#\d+\s+// Method java/lang/String\.charAt:\(I\)C\s+"
    r"\d+:\s+(?:bipush|sipush)\s+(\d+)"
)

chars = {}
for b_idx, c_idx, ascii_val in pattern.findall(disasm):
    idx = int(b_idx or c_idx)
    chars[idx] = chr(int(ascii_val))

assert len(chars) == 34, f"Expected 34 indices, parsed {len(chars)}"
print("".join(chars[i] for i in sorted(chars)))
```

Why does the regex match both `bipush` and `iconst_<n>`? To save bytecode size, JVM compilers emit dedicated 1-byte opcodes (`iconst_0` through `iconst_5`, `0x03..0x08`) for integers `0..5`, `bipush` (`0x10`) for signed 8-bit integers `-128..127`, and `sipush` (`0x11`) for larger 16-bit values. A script matching only `bipush` would silently drop indices `0..5`—chopping `"picoCT"` straight off the front of the flag! Adding `assert len(chars) == 34` catches missing indices before you waste time testing a truncated string against `java KeygenMe`.

One more compiler nuance worth keeping in mind on other `.class` reversing targets: depending on the JDK version and how the Java condition was written (`==` vs `!=`), `javac` flips the branch opcode between `if_icmpeq` and `if_icmpne`. Fortunately, our `javap -c` scraper reads the pushed index and expected character constant *before* the branch instruction, so it stays resilient regardless of branch polarity—and piping the final candidate directly into `java KeygenMe` confirms the true path end-to-end.

---

## Bytecode Hygiene & Artifact Scanning in Production

Compiled JARs and Android APKs retain readable constant pools and type metadata even after ProGuard or R8 shrinking. Renaming classes from `KeygenMe` to `a.b` only obscures control-flow names; `CONSTANT_String` and `CONSTANT_Utf8` entries stay completely plaintext inside the binary and are immediately recoverable with `javap -v`, `strings`, or `jadx`.

Keep secrets strictly behind authenticated backend endpoints, and wire automated secret scanning (`gitleaks`, `trufflehog`)—plus periodic artifact inspections in CI (`unzip -l build/libs/app.jar` and `javap -v` spot-checks on client modules)—so hardcoded Base64 tokens or `encodedkey` literals never ship in release distributions.

Until next time — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/krypton/sui.gif)
