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
readingTime: 4
---

# picoCTF 2022 — Safe Opener & Fresh Java

Halloo **SuiiKawaii** here! 💙✨ Today we are looking at two Java challenges from picoCTF 2022: **Safe Opener** and **Fresh Java**. Together, they bridge the gap between reading plain `.java` source and recovering logic directly from compiled `.class` JVM bytecode.

![Book](/assets/images/advice/book.gif)

---

## Scope of These Two Reversing Drills

Both challenges hide a hardcoded flag behind an interactive password prompt, but they test two different layers of the Java toolchain:

1. **Safe Opener (`SafeOpener.java`):** Gives us source code where the user's input is Base64-encoded and checked against an embedded `encodedkey` string.
2. **Fresh Java (`KeygenMe.class`):** Gives us only a compiled JVM class file with no `.java` source, requiring bytecode inspection or decompilation.

---

## Decoding SafeOpener.java

In `SafeOpener.java`, `openSafe()` reads a line via `BufferedReader`, converts its bytes using `java.util.Base64.getEncoder()`, and compares the result to a hardcoded constant inside `activate()`:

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

Because Base64 is a reversible 6-bit-per-character encoding scheme—not encryption and not a cryptographic hash—recovering the original input takes a single shell command:

```bash
$ printf '%s' 'cGwzYXMzX2wzdF9tM18xbnQwX3RoM19zYWYz' | base64 -d; echo
pl3as3_l3t_m3_1nt0_th3_saf3
```

Wrap the decoded string in `picoCTF{pl3as3_l3t_m3_1nt0_th3_saf3}` and you have the first flag. The core takeaway here is simple: encoding transforms representation for safe transport, never confidentiality. If you want to double-check your decoded value against the local Java program without guessing, compile `SafeOpener.java` with `javac SafeOpener.java` and pipe the decoded passphrase directly into `java SafeOpener` to confirm it prints `"Sesame open"`.

---

## Inspecting KeygenMe.class at the Bytecode Level

For **Fresh Java**, `file KeygenMe.class` reports `compiled Java class data, version 55.0 (Java 11)`. Even without a third-party decompiler, the JDK ships with `javap`, which disassembles JVM stack instructions cleanly:

```bash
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

Reading those JVM opcodes from top to bottom tells the whole story:
- Offset `34–39` enforces `input.length() == 34`.
- Offset `51–59` evaluates `input.charAt(33) == 125` (`'}'`).
- Subsequent blocks step **backward** from index `33` down to `0`, pushing each expected ASCII code with `bipush` and branching to `"Invalid key"` via `if_icmpeq` / `if_icmpne`.

If you prefer full Java syntax, running CFR (`java -jar cfr.jar KeygenMe.class`) or opening the `.class` file in `jadx-gui` or Ghidra reconstructs the exact nested `if` chain automatically:

```java
if (string.length() != 34) {
    System.out.println("Invalid key");
    return;
}
if (string.charAt(33) != '}') {
    System.out.println("Invalid key");
    return;
}
if (string.charAt(32) != 'd') { ... }
```

---

## Reassembling the Expected Key Programmatically

Rather than reading 34 `bipush` instructions manually from `javap`, we can pipe `javap -c` through Python to extract `(index, ascii_code)` pairs directly from adjacent `charAt` calls:

```python
import re
import subprocess

disasm = subprocess.check_output(["javap", "-c", "KeygenMe.class"], text=True)
pattern = re.compile(
    r"(?:bipush\s+(\d+)|iconst_(\d))\s+"
    r"\d+:\s+invokevirtual\s+#\d+\s+// Method java/lang/String\.charAt:\(I\)C\s+"
    r"\d+:\s+bipush\s+(\d+)"
)

chars = {}
for b_idx, c_idx, ascii_val in pattern.findall(disasm):
    idx = int(b_idx or c_idx)
    chars[idx] = chr(int(ascii_val))

print("".join(chars[i] for i in sorted(chars)))
```

Notice why the regex handles both `bipush` and `iconst_<n>`: the JVM uses dedicated single-byte instructions (`iconst_0` through `iconst_5`) for small constants `0..5` instead of `bipush`, and `sipush` if an integer exceeds signed 8-bit `127` (though ASCII characters fit in `0..127`). Handling `iconst_<n>` alongside `bipush` avoids dropping the first six characters (`picoCT`) when you sort the dictionary! Once reconstructed, pipe the candidate key into `java KeygenMe` locally to verify execution reaches the success branch.

---

## Java Bytecode Retention & Defensive Takeaways

Compiled `.class` files preserve far more metadata than stripped C/C++ binaries: class names, method signatures, parameter types, and exact constant pool entries remain intact unless explicitly obfuscated with tools like ProGuard or R8. Even with identifier renaming, control flow and constant values stay visible in the constant pool.

Never store API keys, license validation secrets, or privileged credentials in client-distributed JARs, Android APKs, or desktop Java apps—move sensitive checks server-side and treat every client binary as public source code.

Until next time — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/advice/suihi.gif)
