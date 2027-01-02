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
readingTime: 5
---

Dumping the first 8 bytes of `KeygenMe.class` (`CA FE BA BE 00 00 00 37`) tells you two things immediately: you are looking at a JVM classfile (`0xCAFEBABE`), and `0x37` (decimal `55`) places it on **Java 11** (major version minus 44). Unlike stripped ELF binaries that discard symbols and types during linking, `.class` files embed field signatures, method descriptors, and a full constant pool by specification so the JVM bytecode verifier can type-check instructions at load time. Tackling **Safe Opener** and **Fresh Java** from picoCTF 2022 together shows how quickly Java reversing moves from source-level encoding mistakes down into raw operand-stack checks.

![Book](/assets/images/picoctf/suisei-5.gif)

---

## Base64 Encoding & Charset Traps in `SafeOpener.java`

**Safe Opener** hands over uncompiled `SafeOpener.java` source: `openSafe()` reads one line through `BufferedReader`, encodes the bytes with `Base64.getEncoder()`, and compares the result inside `activate()`:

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

Standard Base64 packs every 3 input bytes (24 bits) into four 6-bit indices across `A–Z a–z 0–9 + /`, expanding payload size by roughly 33% and appending one `=` pad when `len % 3 == 2` or `==` when `len % 3 == 1`. Because `cGwzYXMzX2wzdF9tM18xbnQwX3RoM19zYWYz` is 36 characters long with zero `=` padding, you immediately know the underlying secret is an exact multiple of 3 bytes (`36 * 3 / 4 = 27` bytes). Remember that Base64 is strictly a binary-to-ASCII **transport encoding** (used in MIME, JSON payloads, and PEM certificates)—there is no secret key and no one-way hashing. Decoding takes one shell command, followed by a local compile-and-run check:

```bash
$ printf '%s' 'cGwzYXMzX2wzdF9tM18xbnQwX3RoM19zYWYz' | base64 -d; echo
pl3as3_l3t_m3_1nt0_th3_saf3
$ javac SafeOpener.java && printf '%s\n' 'pl3as3_l3t_m3_1nt0_th3_saf3' | java SafeOpener
Enter password for the safe: Sesame open
```

Wrap the decoded passphrase in `picoCTF{pl3as3_l3t_m3_1nt0_th3_saf3}`. Two Java implementation details here bite real applications too:
- `BufferedReader.readLine()` strips trailing `\n` or `\r\n` cleanly, whereas `key.getBytes()` without an explicit charset relies on the JVM's default platform encoding (`Cp1252` on older Windows vs. `UTF-8` on Linux prior to Java 18's JEP 400)—always pass `StandardCharsets.UTF_8` in production code.
- If you encounter `-` and `_` instead of `+` and `/` in JWTs or URL parameters, switch `base64 -d` to URL-safe decoding (`base64url` / `Base64.getUrlDecoder()`).

---

## Inspecting the Constant Pool & Operand Stack in `KeygenMe.class`

**Fresh Java** provides only compiled `KeygenMe.class`. Before opening `jadx-gui`, CFR, or Ghidra, inspect the binary with `xxd` and the JDK's built-in `javap` disassembler (`-c` dumps opcodes; `-p` includes private methods):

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

Because the JVM executes on a **stack-based architecture** instead of general-purpose CPU registers, every instruction either pushes operands onto the frame's stack or consumes them from the top:

```text
Offset  Instruction               Operand Stack (bottom -> top)
------  -----------               -----------------------------
  51    aload_2                   [input_ref]               (local slot 2 = user String)
  52    bipush 33                 [input_ref, 33]
  54    invokevirtual charAt(I)C  [input.charAt(33)]
  57    bipush 125                [input.charAt(33), 125 ('}')]
  59    if_icmpeq 71              []  ──> jump to index 32 check if equal
```

Notice how readable the validation flow is even without a decompiler:
- Offsets `34–39` verify `input.length() == 34`, printing `"Invalid key"` (`ldc #29` loads the `CONSTANT_String` entry from the classfile constant pool) on mismatch.
- Offsets `51–59` load local variable slot 2 via `aload_2` (slot `0` holds `args`, slot `1` holds the `Scanner` instance, and slot `2` holds the user's `String`), check `input.charAt(33) == 125` (`'}'`), and subsequent blocks step **backward** from index `33` down to `0`.
- Running `javap -v KeygenMe.class` exposes the full constant pool (`#7`, `#13`, `#25`, `#29`, `#37`), the `LineNumberTable` mapping bytecode offsets back to original Java lines, `StackMapTable` branch-target frames, and the `SourceFile` attribute (`KeygenMe.java`)—all preserved unless explicitly stripped with `javac -g:none`.

Decompiling `KeygenMe.class` with CFR (`java -jar cfr.jar KeygenMe.class`) or `jadx-gui` collapses those stack operations straight back into nested `if` statements:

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

## Automated Extraction & JVM Opcode Nuances

A short Python scraper over `javap -c` reconstructs all 34 characters cleanly, as long as you handle the JVM's compact constant opcodes:

```python
import re
import subprocess

disasm = subprocess.check_output(["javap", "-c", "-p", "KeygenMe.class"], text=True)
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
flag = "".join(chars[i] for i in sorted(chars))
print(flag)
```

Why must the regex match both `bipush` and `iconst_<n>` (plus `sipush` for character constants)? To keep `.class` bytecode compact, `javac` emits 1-byte opcodes `iconst_0`..`iconst_5` (`0x03..0x08`) for integers `0..5`, `bipush` (`0x10`) for signed 8-bit values `-128..127`, and `sipush` (`0x11`) for 16-bit values above `127`. Matching only `bipush` silently skips indices `0..5`—chopping `"picoCT"` straight off the front of the flag! Adding `assert len(chars) == 34` catches missing opcodes before you test the candidate by piping it back into `java KeygenMe` (`echo "<flag>" | java KeygenMe`).

One more compiler nuance on other `.class` targets: depending on JDK version and source comparison polarity (`==` vs `!=`), `javac` flips between `if_icmpeq` and `if_icmpne`. Because the regex extracts the pushed index and target character *before* the branch instruction, it remains immune to branch inversion.

---

## Bytecode Hygiene & Artifact Auditing in CI

Shipping compiled JARs or Android APKs—even after ProGuard or R8 shrinking—never hides hardcoded credentials. Renaming classes from `KeygenMe` to `a.b` only scrambles identifier names; `CONSTANT_String` and `CONSTANT_Utf8` entries stay plaintext inside the constant pool and remain immediately visible via `javap -v`, `strings`, or `jadx` (because the JVM must still materialize those literal strings in memory at runtime).

Keep verification secrets on authenticated backend services, and run automated secret scanners (`gitleaks`, `trufflehog`) alongside build-artifact audits in CI (`unzip -l build/libs/app.jar` followed by `javap -v` or `strings -n 12` spot checks on compiled client modules) so Base64-wrapped passwords or character-by-character checks never ship in release binaries.

Until next time — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/krypton/sui.gif)
