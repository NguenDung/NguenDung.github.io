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
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ Reverse-engineering challenges don't always start with stripped ELF binaries; sometimes the nastiest knot to untangle is a deceptively short Python script mutating nested lists in place. In **picoCTF 2025 — Quantum Scrambler**, the challenge feeds your flag through a loop of list splices and nested appends until the output looks like an intimidating wall of brackets and `0x` hex tokens. Let's trace the exact data-structure invariant and unwind it cleanly.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Challenge Mechanics: Why "Quantum" Means Tangled References

When you connect to the challenge service (or inspect the provided Python source), you receive a serialized Python list literal full of nested sublists containing two-character hex strings like `'0x70'`, `'0x69'`, `'0x63'`, `'0x6f'`.

Looking closely at the scrambler logic, the flag is first converted into a list of single-element hex lists:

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

Look closely at what those two lines inside the `while` loop actually do to Python object references:

1. `A[i - 2] += A.pop(i - 1)` pops the single-element list at `i - 1` (removing it from `A` and shifting subsequent elements left) and concatenates its hex token onto the end of `A[i - 2]`. Notice that `A[i - 2]` now holds **two** original hex strings in order: its own byte followed by the popped neighbor's byte!
2. `A[i - 1].append(A[:i - 2])` takes a shallow slice of the prefix `A[:i - 2]` and appends that **nested list** as the second item inside `A[i - 1]`—creating deeply nested copies of earlier pairs inside a `list` object, while `A[i - 1][0]` remains the untouched hex string at that position.

Because `A` shrinks by 1 on every iteration while `i` increments by 1, the loop advances by skipping over every newly merged pair, weaving earlier prefix slices deeper into the structure without ever destroying or reordering the original top-level hex tokens!

---

## Verifying the Structural Invariant

Before writing a solver, test the hypothesis on a known dummy flag like `b"picoCTF{test_flag}"` in a local Python session. Inspecting each top-level entry of `scrambled` confirms where the original bytes survive:

```python
sample = scramble(b"picoCTF{test_flag}")
for idx, entry in enumerate(sample):
    scalars = [x for x in entry if isinstance(x, str)]
    nested_count = sum(1 for x in entry if isinstance(x, list))
    print(f"idx={idx:2d} | scalars={scalars} | nested_lists={nested_count}")
```

Running that check produces a crystal-clear pattern:

```text
idx= 0 | scalars=['0x70', '0x69'] | nested_lists=0
idx= 1 | scalars=['0x63', '0x6f'] | nested_lists=1
idx= 2 | scalars=['0x43', '0x54'] | nested_lists=1
idx= 3 | scalars=['0x46', '0x7b'] | nested_lists=1
...
```

Look at those hex values: `0x70` (`'p'`), `0x69` (`'i'`), `0x63` (`'c'`), `0x6f` (`'o'`), `0x43` (`'C'`), `0x54` (`'T'`), `0x46` (`'F'`), `0x7b` (`'{'`). Every top-level entry `entry` in `A` preserves the original flag bytes in exact sequential order as its **top-level string elements** (`isinstance(x, str)`), while every `list` element inside `entry` is just a redundant historical snapshot from `A[:i - 2]`.

---

## Writing a Safe, Minimal Inverse Extractor

One critical detail when parsing challenge output: **never pass remote output to Python's `eval()`**. Even if a challenge server is trusted during a CTF, building the habit of using `ast.literal_eval()` prevents arbitrary code execution if an output stream is ever tampered with.

Also note that `scramble` runs `while i < len(A)`: depending on whether `len(flag)` is even or odd, the final top-level element of `A` may hold one scalar string instead of two (for instance, `['0x7d']` or `['0x7d', [...]]`). Filtering strictly for `isinstance(tok, str)` at the top level of each item in `nested` handles both even and odd flag lengths cleanly without indexing crashes:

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

Testing it end-to-end with a pipe against our dummy generator:

```bash
$ python3 -c "from scrambler import scramble; print(scramble(b'picoCTF{test_flag}'))" | python3 solve.py
picoCTF{test_flag}
```

---

## Engineering Lessons: Aliasing & Obfuscation

Beyond solving the CTF puzzle, **Quantum Scrambler** highlights two real software security lessons:

- **Shallow-copy aliasing creates silent state corruption:** Notice that `A[:i - 2]` creates a shallow slice of list references, not a deep copy. In production code, mutating nested lists after shallow slicing mutates historical snapshots retroactively, which leads to subtle TOCTOU and state-desync bugs. Always treat shared mutable state carefully or use immutable tuples (`tuple`) when recording snapshots.
- **Data-structure scrambling is encoding, not confidentiality:** No secret key is involved in the scrambler. Whenever you inspect unfamiliar obfuscated payloads—whether in a CTF or malware triage—check whether the transform preserves leaf tokens verbatim before trying to invert every nested branch by hand.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
