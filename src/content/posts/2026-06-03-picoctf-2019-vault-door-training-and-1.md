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
readingTime: 4
---

# picoCTF — Vault-Door Training & Vault-Door 1

Halloo **SuiiKawaii** here! 💙✨ Today we are opening the Vault-Door sequence in Java, starting with **Vault-Door Training** and **Vault-Door 1**. Both challenges hand us uncompiled `.java` source files, making them ideal practice for reading validation routines and turning tedious manual string reassembly into fast, repeatable automation.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Challenge Overview

Unlike compiled native binaries, source-level reversing challenges let us inspect control flow directly before running anything. In both challenges, the program prompts on `System.in` for a flag string formatted as `picoCTF{...}`, strips the wrapper, and passes the inner secret to `checkPassword(String password)`:

```java
String userInput = scanner.next();
String input = userInput.substring("picoCTF{".length(), userInput.length() - 1);
if (vaultDoor.checkPassword(input)) {
    System.out.println("Access granted.");
} else {
    System.out.println("Access denied!");
}
```

Notice the subtle assumption in `substring`: the code slices from index `8` up to `length() - 1` without first checking `startsWith("picoCTF{")` or `endsWith("}")`. That means `checkPassword()` only validates the 32-character inner payload, and we must re-wrap the recovered string in `picoCTF{...}` before submitting.

---

## Inspecting VaultDoorTraining.java

`VaultDoorTraining.java` serves as a baseline sanity check for reading Java control flow. Inside `checkPassword()`, the method evaluates a single direct comparison against an inline `String` literal:

```java
public boolean checkPassword(String password) {
    return password.equals("w4rm1ng_Up_w1th_jAv4_ec8723e9235");
}
```

Running `grep` or simply opening the file immediately exposes the expected payload (`w4rm1ng_Up_w1th_jAv4_...`). Compiling and testing it locally with `javac VaultDoorTraining.java && java VaultDoorTraining` confirms `"Access granted."` when wrapped inside `picoCTF{...}`. There is no hashing, encoding, or runtime transformation—just a literal embedded directly in the source.

Even on a warm-up challenge, verify the exact wrapper rule: because `main()` strips `8` leading characters (`"picoCTF{".length()`) and `1` trailing character (`length() - 1`) without checking what those characters actually are, submitting the inner string *without* `picoCTF{...}` locally would silently chop off the first eight characters of your secret and fail `checkPassword()`. Reading `main()` before testing input avoids confusing false negatives.

---

## Deconstructing the Scrambled Index Logic in VaultDoor1

`VaultDoor1.java` keeps the exact same wrapper logic in `main()`, but breaks the secret apart inside `checkPassword()`:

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

By permuting the order of `charAt(i)` comparisons across 32 boolean clauses joined by `&&`, the author breaks simple `strings` or visual left-to-right reading. Manually copying 32 lines into order is error-prone—especially when adjacent indices like `17` and `18` or `28` and `29` sit far apart in the file. Whenever you see repetitive structural checks like this, write a parser rather than trusting your eyes.

---

## Automated Extraction and Integrity Verification

A short Python script using `re.findall` extracts every `(index, char)` pair, validates that all indices `0..31` are accounted for without gaps or collisions, and prints the reconstructed flag:

```python
import re
from pathlib import Path

source = Path("VaultDoor1.java").read_text(encoding="utf-8")
matches = re.findall(r"password\.charAt\((\d+)\)\s*==\s*'(.)'", source)

chars_by_index = {int(idx): ch for idx, ch in matches}
expected_indices = set(range(32))

if set(chars_by_index.keys()) != expected_indices:
    missing = sorted(expected_indices - set(chars_by_index.keys()))
    raise ValueError(f"Incomplete index coverage; missing: {missing}")

secret = "".join(chars_by_index[i] for i in range(32))
print(f"picoCTF{{{secret}}}")
```

Running this in a local lab directory against `VaultDoor1.java` verifies full index coverage and outputs the candidate flag in one step, which we can immediately verify against the local Java class:

```bash
$ python3 solve_vault1.py
picoCTF{d35cr4mbl3_tH3_cH4r4cT3r5_ff63b0}
$ javac VaultDoor1.java
$ printf 'picoCTF{d35cr4mbl3_tH3_cH4r4cT3r5_ff63b0}\n' | java VaultDoor1
Enter vault password: Access granted.
```

Checking `set(chars_by_index.keys()) == set(range(32))` is a great habit to build early: in harder challenges, a regex might accidentally skip escaped characters such as `'\''` or `'\\'`, and failing fast tells you immediately if your pattern missed a line. Keeping the parser strict rather than silently dropping non-matching lines saves debugging time when a flag fails validation by a single character.

---

## Why Client-Side String Checks Fail in Production

Beyond solving two beginner reversing puzzles, both files illustrate a real-world antipattern: **client-side authorization**. Shipping validation logic and expected secrets inside distributed Java source, `.jar` archives, mobile apps, or browser bundles gives any user full read access to every comparison constant. Shuffling indices, splitting literals across variables, or renaming methods only adds trivial friction (security through obscurity), not confidentiality.

In production software, secrets and access decisions belong behind an authenticated server boundary—comparing password hashes (Argon2id or bcrypt) or verifying signed tokens (HMAC/Ed25519) on infrastructure the caller cannot inspect or patch.

Until next time — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
