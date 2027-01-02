---
title: "picoCTF 2025 — Quantum Scrambler: Unwinding Nested List Mutations"
description: "Tracing in-place Python nested list splicing operations and reconstructing the original hex-encoded bytes cleanly."
pubDate: "2026-06-06"
slug: "picoctf-2025-quantum-scrambler-list-reversing"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 44
difficulty: "Intermediate"
tags: ["picoctf","reverse-engineering","encoding","automation","ctf"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 6
---

Seeing a 200 KB wall of nested square brackets and `'0x..'` hex strings dump out of a 30-byte flag makes it look like you need a recursive AST walker to invert the transform. Spend two minutes tracing Python's `list` object references, though, and the whole puzzle collapses: `A[:i - 2]` only ever copies *shallow pointers* into side-branches while the real flag bytes stay parked sequentially at the top level of the outer list. **picoCTF 2025 — Quantum Scrambler** is a crisp exercise in separating visual nesting noise from actual data-structure invariants.

![Suisei Intro](/assets/images/manpage/suipad.gif)

---

## Tracing the In-Place Mutation Loop

After converting the flag bytes into single-element hex lists (`[['0x70'], ['0x69'], ...]`), the scrambler mutates `A` in place across a shrinking `while` loop:

```python
# Conceptual representation of the initial state and in-place mutation pattern
def scramble(flag_bytes: bytes) -> list:
    A = [[hex(b)] for b in flag_bytes]
    i = 2
    while i < len(A):
        A[i - 2] += A.pop(i - 1)
        A[i - 1].append(A[:i - 2])
        i += 1
    return A
```

Follow a 5-byte input (`A = [['0x41'], ['0x42'], ['0x43'], ['0x44'], ['0x45']]`) through each iteration to see why nothing is ever reordered or lost:

- **Start (`i = 2`, `len(A) = 5`):** `A[0] += A.pop(1)` pops `['0x42']` and appends `'0x42'` onto `A[0]`. Now `A` has length 4: `[['0x41', '0x42'], ['0x43'], ['0x44'], ['0x45']]`. Next, `A[1].append(A[:0])` appends `[]` to `A[1]` (`['0x43', []]`), and `i` becomes `3`.
- **Next (`i = 3`, `len(A) = 4`):** `A[1] += A.pop(2)` pops `['0x44']` and appends `'0x44'` onto `A[1]`, yielding `['0x43', [], '0x44']`. Wait—notice the order! Because `[]` was appended to `A[1]` in the previous step, `'0x44'` lands *after* the nested `[]`, yet still as a direct `str` element of `A[1]`. Then `A[2].append(A[:1])` appends a shallow slice containing a pointer to `A[0]`, and `i` becomes `4`.
- **Loop exits (`i = 4 == len(A)`):** `A` ends with 3 top-level lists: `A[0]` has `'0x41', '0x42'`, `A[1]` has `'0x43', [...], '0x44'`, and `A[2]` has `'0x45', [...]`.

```text
Top-level A (3 elements for 5 bytes)
 ├── A[0] ──► ['0x41', '0x42']
 ├── A[1] ──► ['0x43',  [],  '0x44']
 └── A[2] ──► ['0x45',  [ ──► ptr to A[0] ]]
```

Notice what `A[:i - 2]` does in memory versus text: in CPython, slicing a `list` creates a shallow copy of the element pointers—not a `copy.deepcopy`. So `A[2]` does not duplicate `A[0]` in RAM; it stores a reference to the exact same `PyListObject`. When the server calls `print(A)` or `repr(A)`, however, Python traverses every reachable reference as a tree, inflating a small DAG of shared pointers into an exponentially larger wall of nested brackets!

---

## Proving the Structural Invariant Locally

Before writing a solver, verify the invariant on a synthetic flag (`b"picoCTF{test_flag}"`—18 bytes, even—and an odd-length string like `b"ABCDE"`). Checking what survives directly at the top level of each `entry` in `A` confirms that *every* scalar string belongs to the original flag in strict left-to-right order:

```python
sample = scramble(b"picoCTF{test_flag}")
for idx, entry in enumerate(sample):
    scalars = [x for x in entry if isinstance(x, str)]
    nested_count = sum(1 for x in entry if isinstance(x, list))
    print(f"idx={idx:2d} | scalars={scalars} | nested_lists={nested_count}")
```

```text
idx= 0 | scalars=['0x70', '0x69'] | nested_lists=0
idx= 1 | scalars=['0x63', '0x6f'] | nested_lists=1
idx= 2 | scalars=['0x43', '0x54'] | nested_lists=1
idx= 3 | scalars=['0x46', '0x7b'] | nested_lists=1
...
```

Whether a nested `[]` appears before or after the second hex string in `entry` depends on whether `entry` received a prefix append on the *previous* iteration—`A[0]` never does (`nested_lists=0`), whereas `A[1..k]` receive `A[:i-2]` right before their second byte is merged on the next step (`scalars` still preserves order `['0x63', '0x6f']`). And for odd-length inputs, the final element simply carries one scalar string instead of two. Filtering strictly on `isinstance(item, str)` handles both cases without fragile index assumptions.

---

## Safe Deserialization Without `eval()` Traps

Extracting the flag from raw challenge output requires parsing a Python list literal. A common bad habit in quick scripts is calling `eval(raw_text)`. Never feed remote service output or untrusted text to `eval()`: Python compiles the expression to bytecode and executes arbitrary calls (`__import__('os').system(...)`) immediately.

Instead, use `ast.literal_eval()`, which walks the AST and permits only constant literal nodes (`Constant`, `List`, `Tuple`, `Dict`, `Set`). Be aware of one real-world edge case with `ast.literal_eval()` on deeply nested structures: CPython enforces recursion depth limits (`sys.getrecursionlimit()`, typically 1000 frames) during AST compilation and validation, so an attacker sending `[[[[...` with >1000 nested brackets can trigger `RecursionError` or `MemoryError` (CVE-style parser DoS patterns). Validating input size and nesting depth—or streaming tokens directly—is good practice whenever parsing untrusted serialized literals.

Here is the clean, length-agnostic extractor:

```python
import ast
import sys

def unscramble(raw_text: str) -> bytes:
    nested = ast.literal_eval(raw_text.strip())
    if not isinstance(nested, list):
        raise ValueError("Expected a top-level Python list literal")

    hex_tokens = []
    for entry in nested:
        if not isinstance(entry, list):
            raise ValueError(f"Unexpected non-list entry: {entry!r}")
        for item in entry:
            if isinstance(item, str) and item.startswith("0x"):
                hex_tokens.append(int(item, 16))

    return bytes(hex_tokens)

if __name__ == "__main__":
    raw = sys.stdin.read()
    recovered = unscramble(raw)
    print(recovered.decode("utf-8", errors="replace"))
```

Verify it end-to-end against both even and odd inputs in one command:

```bash
python3 -c "from scrambler import scramble; print(scramble(b'ABCDE'))" | python3 solve.py
python3 -c "from scrambler import scramble; print(scramble(b'picoCTF{test_flag}'))" | python3 solve.py
```

---

## Engineering Lessons: Aliasing Bugs & Safe Parsing

Two production software lessons jump straight out of this scrambler:

- **Shallow-copy aliasing corrupts historical snapshots:** Writing `snapshots.append(state[:])` or `A[:i - 2]` when `state` contains mutable lists or dictionaries creates silent retroactive mutations—changing `state[0]` later silently alters previously recorded snapshots. When storing audit history or rollback checkpoints in Python, freeze items as immutable `tuple` / `frozenset` structures or use `copy.deepcopy()`.
- **Audit for `eval` / `pickle` in automation pipelines:** Scrambling data structures without a secret key provides zero confidentiality, and using `eval()` to parse structured text turns data consumers into RCE targets. Catch unsafe `eval()` or `exec()` calls in CI with `semgrep` or `bandit`:

```bash
rg -n "\b(eval|exec|pickle\.loads)\s*\(" src/
```

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)
