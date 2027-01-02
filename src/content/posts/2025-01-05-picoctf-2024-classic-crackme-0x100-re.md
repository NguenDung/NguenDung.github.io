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
readingTime: 7
---

Opening **picoCTF 2024 — Classic Crackme 0x100** in a decompiler expecting tangled opaque predicates is a pleasant surprise: `main()` boils down to three tight loops carrying `0x55`, `0x33`, and `0x0f` bitmasks followed by a single `memcmp`. Those hex constants are not hand-rolled obfuscation at all—they are the classic SWAR (SIMD Within A Register) parallel bit-count trick repurposed into a deterministic per-index Caesar shift. Once you map out that algebra, the entire binary folds to ten lines of Python.

![Suisei Intro](/assets/images/formulaone/suipad.gif)

---

## Initial ELF Triage & Locating `.rodata` Targets

Before firing up Ghidra, inspect the binary's architecture, symbol state, and read-only strings from the command line:

```bash
$ file crackme100
crackme100: ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, not stripped

$ strings -n 10 crackme100 | grep -E "Enter|SUCCESS|FAILED|^[a-z]{20,}"
Enter the secret password:
SUCCESS! Here is your flag: ...
FAILED!

$ readelf -p .rodata crackme100
```

Because `crackme100` ships **not stripped**, `main` and local helper symbols remain intact, and `.rodata` stores the 50-character lowercase comparison target directly in ASCII. Be careful when copying out of `strings` or `readelf -p .rodata`: adjacent string constants in `.rodata` can visually run together if one is missing a trailing NUL or padding byte, so always confirm the exact 50-byte boundary in Ghidra's data listing or `gdb` (`x/50cb`) before feeding the target string to your solver.

---

## Unpacking the SWAR Bit-Count Loop

Reading `main()` in Ghidra reveals a clean dataflow pipeline from `fgets` down to `memcmp`:

```text
  stdin (fgets -> strip '\n', 50 lowercase chars)
     |
     v
  [Round 0..2] --> for i in 0..49:
     |               shift = swar_popcount_mix(i, 0x55, 0x33, 0x0f, 0x61)
     |               buf[i] = ((buf[i] - 'a' + shift) % 26) + 'a'
     v
  memcmp(buf, target_in_rodata, 50) == 0  -->  decrypt / print flag
```

Cleaning up variable types in Ghidra yields a compact C loop equivalent:

```c
for (int round = 0; round < 3; round++) {
    for (int i = 0; i < len; i++) {
        int r1 = (i % 255) >> 1;
        int r2 = ((i % 255) & 0x55) + (r1 & 0x55);
        int tmp = (r2 & 0x33) + ((r2 >> 2) & 0x33);
        int fix = ((tmp & 0x0f) + (tmp >> 4) + 0x61);

        int shift = (r1 + fix) & 0xff; // Verify exact sum terms in your Ghidra view!
        buf[i] = (char)((((unsigned char)buf[i] - 'a' + shift) % 26) + 'a');
    }
}
```

Why do `0x55` (`01010101₂`), `0x33` (`00110011₂`), and `0x0f` (`00001111₂`) appear together? Those three masks implement an 8-bit **SWAR Hamming weight (popcount)** in three parallel additions. Tracing a concrete index like `i = 13` (`00001101₂`) shows every stage collapsing:

1. Masking with `0x55` sums adjacent 1-bit pairs into four 2-bit counters: `(13 & 0x55) + ((13 >> 1) & 0x55) = 00000101₂ + 00000100₂ = 00001001₂` (2-bit counts `0, 0, 2, 1`).
2. Masking with `0x33` adds neighboring 2-bit counts into two 4-bit nibbles: `(9 & 0x33) + ((9 >> 2) & 0x33) = 00000001₂ + 00000010₂ = 00000011₂` (`0` in the high nibble, `3` in the low nibble).
3. Masking with `0x0f` sums both nibbles into the final popcount (`3`) and adds `0x61` (`'a'`), yielding a deterministic offset derived purely from index `i`.

---

## Why Modular Addition Collapses Without Z3

Some reverse-engineering writeups immediately reach for `z3` here, which works—yet recognizing two structural properties lets you invert the transform algebraically in $O(n)$ time with zero external solvers:

- **Zero cross-position diffusion:** Index `i` never interacts with `buf[j]` for $j \ne i$. Each character slot behaves like an independent substitution cell, identical in weakness to ECB block chaining.
- **Input-independent key schedule:** Because `shift(i)` depends exclusively on `i` and hardcoded masks, every round adds a fixed integer to `buf[i]` modulo `26`, independent of what character sits inside `buf[i]`.

Let $S_i$ be the sum of shifts applied to index $i$ across all three rounds. Because addition modulo $26$ is associative and commutative:

$$y_i \equiv (x_i - \text{'a'} + S_i) \pmod{26} \implies x_i = \bigl((y_i - \text{'a'} - S_i) \bmod 26\bigr) + \text{'a'}$$

Notice that Python's `%` operator always returns a non-negative remainder in `[0, 25]` even when `(y_i - ord('a') - S_i)` drops below zero, whereas C's `%` preserves the dividend's sign—making Python's modular subtraction cleaner than C. When would you actually need `z3` instead? Only when a crackme couples neighboring bytes (`buf[i] ^ buf[i-1]`), uses non-linear S-boxes, or branches across multi-variable polynomial constraints.

### Reading Compiler Magic Constants & Subtle Pitfalls

When cross-checking Ghidra against raw `objdump -d -M intel crackme100`, three compiler translation quirks regularly trip up solver scripts:
1. **Multiplicative inverses instead of `idiv`:** GCC avoids slow integer division for `% 26` and `% 255` by multiplying with magic 32-bit reciprocals (`imul` by `0x4ec4ec4f` for `/ 26` or `0x80808081` for `/ 255`) followed by `sar` and subtraction. Let Ghidra fold those magic constants back into clean `% 26` / `% 255` expressions, and double-check the divisor rather than misreading `0x4ec4ec4f` as a crypto constant.
2. **Signed `sar` vs. unsigned `shr` and 8-bit wrapping:** Python integers have arbitrary precision, so shifting negative intermediates or omitting `& 0xFF` masks diverges from x86 `movzx eax, al` / `and eax, 0xff`. Mask byte widths explicitly wherever the C code narrows to `uint8_t` or `char`.
3. **Round-dependent constants vs. static shifts:** Verify whether the outer `round` counter ever enters the shift expression, and confirm how `crackme100` handles trailing `\n` from `fgets` before reaching the 50-byte `memcmp`.

---

## Building & Verifying the Python Inverse Solver

Before trusting your inverse against the binary, assert a round-trip invariant (`invert(forward(sample)) == sample`) and cross-check your forward function against `crackme100` in `gdb`:

```python
def compute_shift(i: int, secret1: int, secret2: int, secret3: int) -> int:
    # Verify exact intermediate terms against your Ghidra decompilation of main()
    r1 = (i % 255) >> 1
    random1 = ((i % 255) & secret1) + (r1 & secret1)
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
    sample_plain = "suisei" * 8 + "aa"
    assert invert_transform(forward_transform(sample_plain)) == sample_plain
    print("Round-trip self-test passed (50 chars)")
```

## Validating Against `gdb` & Client-Side Trust Lessons

Instead of guessing whether an off-by-one term crept into `compute_shift`, use `gdb` as a ground-truth oracle by passing `"a" * 50` and breaking right on `memcmp`:

```bash
$ python3 -c 'print("a" * 50)' > /tmp/probe.txt
$ gdb -q ./crackme100 -ex "b memcmp" -ex "run < /tmp/probe.txt" -ex "x/50cb \$rdi" -ex "x/50cb \$rsi"
```

Note that because `crackme100` is a **PIE** executable (`ET_DYN`), setting `b memcmp` resolves via the PLT regardless of ASLR base randomization, whereas breaking at a raw `.text` offset requires `starti` plus `piebase` in `pwndbg`. Once `$rdi` (your transformed `"aaaa..."`) matches `forward_transform("a" * 50)` byte-for-byte, feeding the `.rodata` string printed at `$rsi` into `invert_transform` is mathematically guaranteed to pass `memcmp` on the first run.

### Engineering Takeaways

- **Client-side invertible checks are not secrets:** Whether a binary checks `strcmp` against plaintext or runs three rounds of modular shifts before `memcmp`, shipping the verification logic inside a client executable hands the attacker both the algorithm and the target bytes. (And if a local binary merely gates a UI branch without deriving a decryption key from the password, an attacker can even hook `memcmp` via `LD_PRELOAD` to return `0`.)
- **Move trust boundaries server-side:** Enforce authentication on a remote backend using `Argon2id` or `scrypt`. When offline verification is genuinely required—such as signed license checks—ship only an asymmetric **public key** (e.g., Ed25519) so nothing in `.rodata` can ever be inverted into a signing secret.
- **Audit shipped artifacts:** Pair symbol stripping (`strip -s` with split DWARF debuginfo for crash symbolication) with release-pipeline `strings` and secret scanning so test keys never ship in `.rodata`.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)
