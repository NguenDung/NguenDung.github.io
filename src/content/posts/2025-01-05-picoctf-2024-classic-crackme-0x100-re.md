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
readingTime: 6
---

Open **picoCTF 2024 — Classic Crackme 0x100** in a decompiler expecting tangled control flow and instead `main()` hits you with three clean nested loops packed with bitmasks—`0x55`, `0x33`, `0x0f`—followed by a single `memcmp`. Those constants are not random obfuscation; they form a standard parallel bit-count (SWAR popcount) turned into a per-index character shift. Once you spot that algebraic structure, the entire validator inverts in ten lines of Python.

![Suisei Intro](/assets/images/formulaone/suipad.gif)

---

## Profiling the Binary & Extracting `.rodata`

Before opening Ghidra, run `file`, `strings`, and `readelf` to confirm linkage, symbol visibility, and the embedded comparison target:

```bash
$ file crackme100
crackme100: ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, not stripped

$ strings -n 10 crackme100 | grep -E "Enter|SUCCESS|FAILED|^[a-z]{20,}"
Enter the secret password:
SUCCESS! Here is your flag: ...
FAILED!

$ objdump -s -j .rodata crackme100 | head -n 20
```

Because `crackme100` is **not stripped**, `main` is intact, and `.rodata` holds the 50-character lowercase target string directly in plaintext ASCII (check exact bytes with `objdump -s -j .rodata` or `gdb` so you don't accidentally clip or concatenate adjacent strings).

---

## Recognizing SWAR Popcount Inside the Decompiler

Stepping through `main` in Ghidra reveals a direct pipeline:

```text
  stdin (fgets, 50 chars)
     |
     v
  [Round 0..2] --> for i in 0..49:
     |               shift = f(i, 0x55, 0x33, 0x0f, 0x61)   <-- depends ONLY on index i!
     |               buf[i] = ((buf[i] - 'a' + shift) % 26) + 'a'
     v
  memcmp(buf, target_in_rodata, 50) == 0  -->  print flag
```

Cleaning up Ghidra's variable types reconstructs the forward transform in C:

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

Why do `0x55` (`01010101₂`), `0x33` (`00110011₂`), and `0x0f` (`00001111₂`) appear together? That three-line sequence is **SWAR (SIMD Within A Register) Hamming weight** on an 8-bit integer:
1. Masking with `0x55` adds adjacent 1-bit pairs into 2-bit counts.
2. Masking with `0x33` sums adjacent 2-bit counts into 4-bit nibbles.
3. Masking with `0x0f` adds the two nibbles into the final popcount (`0..8`), then adds `0x61` (`'a'`).

---

## Why the Transform Inverts Without Z3 or Brute Force

Notice two structural weaknesses in the algorithm:
- **Zero inter-byte diffusion:** Every position `i` transforms completely independently of `buf[j]` for $j \ne i$, just like ECB mode.
- **Input-independent shifts:** `shift(i)` depends solely on index `i` and fixed constants—never on the character value inside `buf[i]`.

Let $S_i$ be the sum of shifts applied to index $i$ across all three rounds. Because addition modulo $26$ is associative and commutative:

$$y_i \equiv (x_i - \text{'a'} + S_i) \pmod{26} \implies x_i = \bigl((y_i - \text{'a'} - S_i) \bmod 26\bigr) + \text{'a'}$$

### Subtle Disassembly Pitfalls When Porting to Python

When translating decompiled C bit-twiddling into Python, three traps cause off-by-one or wrong-byte bugs:
1. **GCC magic-number division:** In raw x86-64 disassembly (`objdump -d`), the compiler avoids slow `idiv` for `% 26` and `% 255` by emitting **multiplicative inverses** (`imul` by `0x4ec4ec4f` or `0x80808081` followed by `sar`/`shr`). Let Ghidra fold those magic constants back into `% 26`, or verify the divisor before coding.
2. **Signed `sar` vs. unsigned `shr`:** Python integers have arbitrary precision, so shifting negative signed C values (`int8_t`/`int32_t`) behaves differently unless you mask to `& 0xFF` (or `& 0xFFFFFFFF`) explicitly.
3. **Round-dependent constants vs. static shifts:** Always check whether any round counter (`round`) enters the shift formula; if it stays constant across all three iterations, subtracting `s` three times (or `3 * s`) yields the exact same result.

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

To verify your `compute_shift` formula matches the compiled binary byte-for-byte without guessing, break right at `memcmp` in `gdb` using a known 50-character input like `"a" * 50`:

```bash
$ python3 -c 'print("a" * 50)' > /tmp/probe.txt
$ gdb -q ./crackme100 -ex "b memcmp" -ex "run < /tmp/probe.txt" -ex "x/50cb \$rdi" -ex "x/50cb \$rsi"
```

If `$rdi` (your transformed `"aaaa..."`) matches `forward_transform("a" * 50)` in Python, then feeding the `.rodata` string at `$rsi` into `invert_transform` is mathematically guaranteed to pass `memcmp` on the first run.

---

## Engineering Takeaways: Client-Side Secrets & Binary Auditing

- **Client-side transformation is not authentication:** Whether a binary checks `strcmp` against plaintext or runs three rounds of modular shifts before `memcmp`, any local validator ships the entire verification oracle to the attacker—who can invert it statically or bypass the branch with `LD_PRELOAD` hooking `memcmp` to return `0`.
- **Move trust boundaries server-side:** Enforce password checks on a backend using `Argon2id` or `scrypt`, and for offline software licensing verify **asymmetric signatures** (e.g., Ed25519) where the client binary holds only a public key, never a symmetric secret or invertible target string.
- **Audit shipped artifacts:** Integrate secret-scanning and `strings`/symbol checks into release pipelines to ensure debug credentials and `.rodata` test keys never slip into client builds.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)
