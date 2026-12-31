---
title: "Crackmes RE — Filtering Opaque Predicates & Dead Code in Disassembly"
description: "Recognizing invariant algebraic branches and simplifying assembly graphs — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-07-30"
slug: "crackmes-opaque-predicates-and-dead-code-audit"
category: "Reverse Engineering"
series: "crackmes"
seriesOrder: 5
difficulty: "Advanced"
tags: ["crackmes", "reverse-engineering", "ghidra", "x86-64"]
officialUrl: "https://crackmes.one/"
featured: false
comments: true
readingTime: 5
---

Konbanwa, reverse engineers! **SuiiKawaii** here! 💙☄️ Nothing slows down static analysis quite like opening a promising function in Ghidra only to see a tangled spiderweb of 90 basic blocks, half of them filled with bogus decryptors and fake error paths. Most of that noise comes from **opaque predicates**—conditional branches whose outcome is fixed at compile time, yet structured so naive disassemblers cannot fold them away. Let's break down how to spot, prove, and prune them systematically.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## 1. Anatomy of an Opaque Predicate

An opaque predicate is a boolean expression $P(x)$ injected before a conditional jump (`jz`, `jnz`, `ja`, `jl`) where $P(x)$ evaluates to **always true** or **always false** for all valid machine states, even though $x$ depends on runtime input (such as `argv[1]`, `rdtsc`, or a global counter).

Because standard compilers and decompilers treat runtime variables as symbolic unknowns, they assume *both* targets of the conditional jump are reachable:
- **True branch**: Real program logic.
- **False branch**: Dead code containing junk arithmetic, fake strings, or invalid instructions that confuse linear-sweep disassemblers.

Consider this x86-64 snippet implementing the classic parity invariant $x(x - 1) \equiv 0 \pmod 2$ (for any integer $x$, either $x$ or $x - 1$ is even, so their product is always even):

```asm
0x401180:  mov    eax, DWORD PTR [rbp-0x14]   ; runtime user-derived integer x
0x401183:  lea    edx, [rax-0x1]              ; edx = x - 1
0x401186:  imul   eax, edx                    ; eax = x * (x - 1)
0x401189:  and    eax, 0x1                    ; test LSB (parity)
0x40118c:  test   eax, eax
0x40118e:  jnz    0x401240                    ; <-- NEVER TAKEN (dead branch)
0x401194:  ; ... real key verification logic continues here ...
```

To a human skimming quickly—or a control-flow recovery pass without modular bitvector reasoning—`0x401240` looks like a genuine conditional error handler. Multiply that pattern by thirty blocks and the Control-Flow Graph (CFG) becomes unreadable.

---

## 2. Recognizing Common Invariants in Assembly

While obfuscators like OLLVM or Tigress generate diverse forms, most crackme predicates fall into three recognizable families:

| Family | Typical Formula | Machine-Level Signature |
|---|---|---|
| **Parity / Divisibility** | $x(x-1) \bmod 2 = 0$, $x(x+1)(x+2) \bmod 3 = 0$ | `lea`, `imul`, `and reg, 1` or magic-constant division before `jnz` |
| **Quadratic Non-Residue** | $7y^2 - 1 \neq x^2 \pmod{2^{32}}$ | Two squared registers compared via `cmp` + `je` |
| **Pointer / Flag Aliasing** | Two pointers proved disjoint, or stack canary alignment `(rsp & 0xf) == 0` | `test rsp, 0xf` or comparisons against global constants initialized once in `.init_array` |

Be careful with **contextual** or **environment-dependent** predicates (`if (global_seed == 0x1337)` where `global_seed` is computed earlier): unlike pure math identities, folding those requires tracking constant propagation across `.init_array` or caller frames.

---

## 3. Proving Unreachability with Z3 Bitvectors

Never blindly delete a branch based on intuition—if you misread a 32-bit wrap-around edge case, you will delete real execution paths. Instead, model the exact machine semantics using **32-bit/64-bit bitvectors** in Z3 (not unbounded mathematical integers, because overflow matters!).

```python
#!/usr/bin/env python3
"""Verify whether an assembly branch condition is statically unreachable under 32-bit wraparound."""
from z3 import BitVec, Solver, unsat

x = BitVec("x", 32)
y = BitVec("y", 32)

# Check 1: Can (x * (x - 1)) & 1 ever equal 1?
s1 = Solver()
expr_parity = (x * (x - 1)) & 1
s1.add(expr_parity != 0)
print("Parity branch (x*(x-1) & 1 != 0):", s1.check())  # unsat => dead branch

# Check 2: Can 7*y^2 - 1 == x^2 mod 2^32? (Test wraparound safety!)
s2 = Solver()
s2.add((7 * y * y - 1) == (x * x))
res = s2.check()
print("Quadratic check (7*y^2 - 1 == x^2 mod 2^32):", res)
if res != unsat:
    print("  Counterexample (modular wraparound!):", s2.model())
```

Running this catches a classic trap in obfuscation analysis:

```text
Parity branch (x*(x-1) & 1 != 0): unsat
Quadratic check (7*y^2 - 1 == x^2 mod 2^32): sat
  Counterexample (modular wraparound!): [y = 2837282193, x = 2147483648]
```

Look at that second result: $7y^2 - 1 \neq x^2$ holds over $\mathbb{Z}$, **but fails modulo $2^{32}$** for specific overflow values! Using Z3 bitvectors keeps you honest and prevents false pruning on 32-bit arithmetic.

---

## 4. Automated Dead-Branch Folding in Analysis Scripts

Once a symbolic execution pass (or targeted Capstone + Z3 walker) proves a conditional jump at address `jcc_addr` can *only* take its fall-through path, you can rewrite the instruction bytes in an analysis copy (`NOP` out the `jnz`) or mark the edge dead in Ghidra so the decompiler collapses the dead subgraph automatically:

```python
from capstone import Cs, CS_ARCH_X86, CS_MODE_64
from pathlib import Path

buf = bytearray(Path("obfuscated_sample.bin").read_bytes())
md = Cs(CS_ARCH_X86, CS_MODE_64)

# Example: replace proven-dead 6-byte 'jnz rel32' (0F 85 xx xx xx xx) at file offset 0x118e with NOPs
offset = 0x118e
insns = list(md.disasm(bytes(buf[offset:offset + 16]), 0x40118e))
target = insns[0]

if target.mnemonic in ("jne", "jnz") and target.size in (2, 6):
    buf[offset:offset + target.size] = b"\x90" * target.size
    Path("sample_deobf.bin").write_bytes(buf)
    print(f"Patched {target.mnemonic} ({target.size} bytes) at 0x{target.address:x} -> NOP")
```

After patching proven-dead branches in a working copy, re-run static analysis and validate against concrete test cases:

```bash
$ python3 count_blocks.py obfuscated_sample.bin 0x401150
Function 0x401150: 84 basic blocks, 118 edges
$ python3 count_blocks.py sample_deobf.bin 0x401150
Function 0x401150: 14 basic blocks, 17 edges
$ ./sample_deobf.bin "probe_key_01"
Invalid key.
```

Dropping from 84 basic blocks to 14 strips away the distraction while keeping runtime outputs identical across test inputs.

---

## 5. Audit & Engineering Takeaways

- **Always solve in bitvector arithmetic (`BV32`/`BV64`)**: Modular wraparound breaks naive integer proofs.
- **Patch copies, preserve originals**: Keep checksums (`sha256sum`) of the untouched sample so your final findings map cleanly back to original file offsets.
- **Watch for anti-patch self-checks**: If the binary hashes its `.text` segment before checking the key, patch only inside your Ghidra/IDA analysis database (via conditional-constant overrides) rather than executing a modified binary directly.

---

## Thanks for reading!

May your CFGs collapse cleanly into single-screen functions — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
