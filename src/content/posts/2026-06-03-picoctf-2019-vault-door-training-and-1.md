---
title: "picoCTF — Vault-Door Training & Vault-Door 1"
description: "Java reverse engineering walkthrough for picoCTF Vault-Door Training and Vault-Door 1: reconstructing a scrambled charAt() password check in Python."
pubDate: "2026-08-17"
slug: "picoctf-2019-vault-door-training-and-1"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 23
difficulty: "Beginner"
tags: ["picoctf", "reverse-engineering", "recon", "automation"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 6
---

# picoCTF — Vault-Door Training & Vault-Door 1

Whenever you inherit a source-level reversing challenge, resist the urge to jump straight into `checkPassword()` before reading `main()`. In both **Vault-Door Training** and **Vault-Door 1**, `main()` slices user input blindly using `"picoCTF{".length()` and `userInput.length() - 1` without validating the prefix or suffix first. Anyone feeding the inner secret directly into the binary without its wrapper loses the first eight characters—or triggers a `StringIndexOutOfBoundsException` if the input is shorter than nine characters.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## Tracing Input Slicing Before Validation

Both challenges distribute uncompiled `.java` source files that read a single token via `java.util.Scanner` and hand a substring to `checkPassword(String password)`:

```text
userInput:  "picoCTF{................................}"
             |<- 8 ->|<- 32-char inner secret ->|<- 1 ->|
                     ^                          ^
            index 8 (inclusive)        length() - 1 (exclusive)
                     \                          /
                      +--> checkPassword(input)
```

```java
String userInput = scanner.next();
String input = userInput.substring("picoCTF{".length(), userInput.length() - 1);
if (vaultDoor.checkPassword(input)) {
    System.out.println("Access granted.");
} else {
    System.out.println("Access denied!");
}
```

Two practical details stand out immediately in `main()`:
- `scanner.next()` splits on whitespace, not newlines, so any password containing a space would truncate early.
- `substring(8, len - 1)` never asserts `userInput.startsWith("picoCTF{")` or `userInput.endsWith("}")`. Locally, passing `xxxxxxxx<secret>x` would actually pass `checkPassword()`, whereas passing `<secret>` bare slices off characters `0..7` and fails mysteriously.

---

## Baseline Control Flow in VaultDoorTraining.java

`VaultDoorTraining.java` acts as a warm-up for Java control-flow inspection. Inside `checkPassword()`, the method performs a single `String.equals()` comparison against a literal embedded directly in source:

```java
public boolean checkPassword(String password) {
    return password.equals("w4rm1ng_Up_w1th_jAv4_ec8723e9235");
}
```

Note what `String.equals()` checks under the hood in Java: it tests reference identity (`this == anObject`) first, compares string lengths, and then walks the backing `byte[]` (Java 9+ Compact Strings) or `char[]` left-to-right, returning `false` on the very first mismatched code unit. Even if you decompile `VaultDoorTraining.class` back into bytecode with `javap -c`, the string literal sits intact inside the classfile constant pool (`ldc`), meaning there is no hashing, encoding, or runtime key derivation anywhere in the binary. Compiling and running it locally verifies the wrapper assumption cleanly:

```bash
$ javac VaultDoorTraining.java
$ printf 'picoCTF{w4rm1ng_Up_w1th_jAv4_ec8723e9235}\n' | java VaultDoorTraining
Enter vault password: Access granted.
```

---

## Deconstructing Scrambled `charAt()` Clauses in VaultDoor1

`VaultDoor1.java` keeps the exact same `main()` wrapper but scatters the 32-character check inside a single short-circuiting boolean expression:

```java
public boolean checkPassword(String password) {
    return password.length() == 32 &&
           password.charAt(0)  == 'd' &&
           password.charAt(29) == 'a' &&
           password.charAt(4)  == 'r' &&
           password.charAt(2)  == '5' &&
           password.charAt(23) == 'r' &&
           password.charAt(3)  == 'c' &&
           password.charAt(17) == '4' &&
           // ... 25 more scrambled charAt() checks ...
           password.charAt(15) == 'c';
}
```

At the JVM level, `javac` compiles those 33 `&&` clauses into sequential `if_icmpne` branch instructions with the length guard (`password.length() == 32`) placed upfront. Because Java's `&&` operator short-circuits left-to-right, any input shorter than 32 characters fails at clause one and returns `false` before `password.charAt(29)` can throw `StringIndexOutOfBoundsException`.

Visually transcribing 32 out-of-order clauses almost guarantees a swap—especially when symmetric indices like `12`/`21` or adjacent lines `17`/`18` sit dozens of lines apart. Even worse, Java's `char` type is an unsigned 16-bit UTF-16 code unit (`0..65535`), and the Java compiler resolves `\uXXXX` Unicode escapes during lexical translation *before* tokenizing strings, comments, or character literals. Treating the `.java` file as structured text with strict validation beats manual copying every time.

---

## Strict Extraction & Verification in Python

When writing quick source parsers in reversing, silent partial matches are worse than crashes. A robust extraction script should enforce three invariants: every index `0..31` is matched, no index appears twice with conflicting values, and escaped Java char literals (such as `'\''` or `'\\'`) are decoded cleanly rather than skipped by an overly narrow regex:

```python
import re
from pathlib import Path

source = Path("VaultDoor1.java").read_text(encoding="utf-8")
matches = re.findall(r"password\.charAt\((\d+)\)\s*==\s*'([^'\\]|\\.)'", source)

chars_by_index = {}
for idx_str, raw_ch in matches:
    idx = int(idx_str)
    ch = raw_ch.encode("utf-8").decode("unicode_escape") if raw_ch.startswith("\\") else raw_ch
    if idx in chars_by_index and chars_by_index[idx] != ch:
        raise ValueError(f"Conflicting constraints at index {idx}")
    chars_by_index[idx] = ch

expected_indices = set(range(32))
if set(chars_by_index.keys()) != expected_indices:
    missing = sorted(expected_indices - set(chars_by_index.keys()))
    raise ValueError(f"Incomplete index coverage; missing: {missing}")

secret = "".join(chars_by_index[i] for i in range(32))
print(f"picoCTF{{{secret}}}")
```

Running the solver and piping its output directly back into the compiled class closes the verification loop in two seconds:

```bash
$ python3 solve_vault1.py
picoCTF{d35cr4mbl3_tH3_cH4r4cT3r5_ff63b0}
$ javac VaultDoor1.java
$ printf 'picoCTF{d35cr4mbl3_tH3_cH4r4cT3r5_ff63b0}\n' | java VaultDoor1
Enter vault password: Access granted.
```

That explicit conflict check (`if idx in chars_by_index and chars_by_index[idx] != ch`) and missing-index assertion (`set(chars_by_index.keys()) != expected_indices`) pay off quickly as Vault-Door challenges grow trickier. Whenever an extractor silently skips a line—say, an escaped quote or a shifted index—failing loudly with the exact missing offset tells you immediately which regex assumption broke instead of feeding a 31-character string into `java VaultDoor1`.

---

## Hardening Client-Side Validation & Catching Hardcoded Secrets

Both Vault-Door exercises demonstrate why **client-side authorization** is fundamentally broken. Whether a developer writes a single `equals()` literal, shuffles `charAt()` comparisons, or runs an identifier minifier, any user holding the `.java` source, `.jar`, APK, or web bundle controls the execution environment and can inspect every constant.

In real engineering pipelines, fix this at two points:
1. **Move trust decisions server-side with constant-time checks:** Never compare secrets, license keys, or API tokens in client code. On the backend, verify user passwords against Argon2id/bcrypt digests, or compare HMAC/API tokens with `MessageDigest.isEqual()` in Java (`hmac.compare_digest()` in Python) rather than `String.equals()`. Standard `String.equals()` exits immediately on the first mismatched character, creating a measurable timing side channel that leaks prefix guesses over low-jitter networks; constant-time comparison runs over the full byte length regardless of where a mismatch occurs.
2. **Automate secret & pattern detection in CI:** Pair pre-commit or CI scanners (`semgrep`, `gitleaks`) with lightweight AST rules flagging hardcoded credential literals or suspicious `charAt()` / `equals()` password checks inside client modules (`src/client/`, Android `app/`, or frontend bundles). Catching hardcoded validator logic in pull requests prevents secrets from ever landing in release JARs or git history.

```bash
$ rg -n 'password\.(equals|charAt)\(' src/
```

Even a one-line audit check in CI surfaces client-side comparison antipatterns before they ship.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/crypto/sui.gif)
