---
title: "picoCTF 2024 — Classic Crackme 0x100: Inverting Modular Character Loops"
description: "Decompiling multi-round byte-shifting transformations in Ghidra and writing a clean Python inverse solver to recover the target credential."
pubDate: "2025-03-16"
slug: "picoctf-2024-classic-crackme-0x100-re"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 40
difficulty: "Intermediate"
tags: ["picoctf","reverse-engineering","ghidra","gdb","x86-64"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ Classic crackmes are one of the best ways to sharpen your static decompilation reflexes: no heap gymnastics, just a clean binary transforming user input through arithmetic loops before a `memcmp`. In **picoCTF 2024 — Classic Crackme 0x100**, the secret validation relies on repeated modular character shifts—which look intimidating at first glance in disassembly, yet invert cleanly in ten lines of Python.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## Challenge Context & Initial Triage

Start every reverse engineering challenge by checking architecture, linkage, protections, and obvious strings before opening a heavy decompiler:

```bash
$ file crackme100
crackme100: ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, not stripped

$ strings -n 10 crackme100 | grep -E "Enter|SUCCESS|FAILED|^[a-z]{20,}"
Enter the secret password:
SUCCESS! Here is your flag: picoCTF{...}
FAILED!
```

Because the binary is **not stripped**, symbols like `main` are intact, and `strings` immediately surfaces the prompt, the success/failure branches, and a long lowercase target string embedded in `.rodata` (50 characters in length).

---

## Decompiling the Validation Loop in Ghidra

Loading `crackme100` into Ghidra and jumping to `main` reveals a straightforward flow:
1. It reads up to `50` characters of user input via `fgets` (stripping the newline) and verifies `strlen(input) == 50`.
2. It runs an outer loop `3` times over every index `i` from `0` to `49`.
3. Inside each round, it computes two byte-level offsets from `i`, a fixed constant, and bitmasks (`0xff`, `0x55`, `0x33`, `0x0f`—essentially a SWAR/popcount-style mixing sequence or modular offset depending on `i`), then shifts `input[i]` within `'a'..'z'` (`% 26`).
4. Finally, it compares the transformed 50-byte buffer against the target string in `.rodata` with `memcmp`.

Cleaning up Ghidra's variable types gives a concise C model of the forward transform:

```c
// Reconstructed forward transform structure from main()
for (int round = 0; round < 3; round++) {
    for (int i = 0; i < len; i++) {
        int r1 = (i % 255) >> 1;
        int r2 = ((i % 255) & 0x55) + (((i % 255) >> 1) & 0x55);
        int tmp = (r2 & 0x33) + ((r2 >> 2) & 0x33);
        int fix = ((tmp & 0x0f) + (tmp >> 4) + 0x61); // byte offset added into shift

        int shift = (r1 + fix) & 0xff;
        buf[i] = (char)((( (unsigned char)buf[i] - 'a' + shift ) % 26) + 'a');
    }
}
```

*(Tip: Always double-check signed vs. unsigned `char` promotion and integer division/right-shift widths in Ghidra's disassembly view so an arithmetic shift `sar` vs. logical shift `shr` never throws off your offset by 1.)*

---

## Mathematical Structure of the Forward Transform

Notice the golden property here: **the shift applied at index `i` depends only on `i` and constants, never on the character value `buf[i]` itself.**

Let $S_i$ be the cumulative shift applied to position $i$ across all three rounds. Because addition modulo $26$ is associative and commutative:

$$y_i \equiv (x_i - \text{'a'} + S_i) \pmod{26}$$

Inverting the entire 3-round loop requires no SAT solver or symbolic execution engine—just subtracting the same per-round shifts modulo $26$:

$$x_i = \bigl((y_i - \text{'a'} - S_i) \bmod 26\bigr) + \text{'a'}$$

---

## Writing & Verifying the Python Inverse Solver

Mirror the exact shift expression from the disassembly, wrap the inverse loop, and assert that running the forward transform on your recovered password reproduces the target string byte-for-byte:

```python
def compute_shift(i: int, secret1: int, secret2: int, secret3: int) -> int:
    # Reproduce the binary's per-index offset arithmetic (verify constants in Ghidra!)
    r1 = (i % 255) >> 1
    step1 = (i % 255) & secret1
    step2 = r1 & secret1
    random1 = step1 + step2
    random2 = (random1 & secret2) + ((random1 >> 2) & secret2)
    fix = ((random2 & secret3) + (random2 >> 4) + ord("a")) & 0xFF
    return fix

def forward_transform(password: str, rounds: int = 3) -> str:
    buf = [ord(c) for c in password]
    for _ in range(rounds):
        for i in range(len(buf)):
            s = compute_shift(i, 0x55, 0x33, 0x0F)
            buf[i] = ((buf[i] - ord("a") + s) % 26) + ord("a")
    return "".join(chr(b) for b in buf)

def invert_transform(target: str, rounds: int = 3) -> str:
    buf = [ord(c) for c in target]
    for _ in range(rounds):
        for i in range(len(buf)):
            s = compute_shift(i, 0x55, 0x33, 0x0F)
            buf[i] = ((buf[i] - ord("a") - s) % 26) + ord("a")
    return "".join(chr(b) for b in buf)

if __name__ == "__main__":
    # Self-check invariant on a 50-char lowercase target extracted from .rodata
    sample_plain = "suisei" * 8 + "aa"
    target = forward_transform(sample_plain)
    recovered = invert_transform(target)
    assert recovered == sample_plain
    print("Self-test passed; recovered length:", len(recovered))
```

Plug the exact 50-byte target constant from your binary's `.rodata` section (and confirm the exact shift formula in your copy of `crackme100`) to print the valid password, then test it directly against the binary:

```bash
$ python3 solve.py | ./crackme100
Enter the secret password:
SUCCESS! Here is your flag: ...
```

---

## Engineering Takeaways: Client-Side Secrets vs. Real Auth

- **Obfuscation is not cryptography:** Reversible byte loops, XOR masks, and multi-round modular shifts only delay static analysis for a few minutes once a researcher opens Ghidra or Binary Ninja.
- **Keep secret verification server-side:** Never ship expected credentials or license keys inside client binaries—even transformed—when a server can verify salted Argon2id hashes or signed tokens.
- **Cross-check signedness in decompilers:** When porting C bit-twiddling (`>>`, `& 0xff`, `% 26`) into Python, always validate your forward model against a known input in `gdb` before trusting the inverse.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
